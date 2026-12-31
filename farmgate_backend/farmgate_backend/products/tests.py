from io import BytesIO
from tempfile import TemporaryDirectory

from PIL import Image
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.request import Request
from rest_framework.test import APIRequestFactory, APITestCase

from accounts.models import User
from orders.models import Order, OrderItem
from products.models import Product, ProductImage, ProductReview, RestockAlert
from products.serializers import ProductListSerializer
from products.views import ProductListCreateView


class ProductSerializationQueryTests(TestCase):
	def test_catalog_serialization_uses_constant_queries(self):
		farmer = User.objects.create_user(username='farmer', role='farmer')
		customer = User.objects.create_user(username='customer')
		for index in range(3):
			product = Product.objects.create(
				farmer=farmer,
				name=f'Mango {index}',
				description='Fresh mangoes',
				price_per_unit='50.00',
			)
			ProductReview.objects.create(
				product=product,
				customer=customer,
				rating=5,
				comment='Fresh',
			)

		view = ProductListCreateView()
		view.request = Request(APIRequestFactory().get('/api/products/'))
		queryset = view.get_queryset()

		with self.assertNumQueries(1):
			serialized = ProductListSerializer(queryset, many=True).data

		self.assertEqual(len(serialized), 3)
		self.assertEqual([item['avg_rating'] for item in serialized], [5.0, 5.0, 5.0])


class ProductCatalogPaginationTests(APITestCase):
	def test_catalog_is_paginated_and_omits_review_bodies(self):
		farmer = User.objects.create_user(username='catalog-farmer', role='farmer')
		customer = User.objects.create_user(username='catalog-customer')
		for index in range(25):
			product = Product.objects.create(
				farmer=farmer,
				name=f'Mango {index}',
				description='Fresh mangoes',
				price_per_unit='50.00',
			)
			if index == 0:
				ProductReview.objects.create(
					product=product,
					customer=customer,
					rating=5,
					comment='Great mangoes',
				)

		response = self.client.get('/api/products/')

		self.assertEqual(response.status_code, 200)
		self.assertEqual(response.data['count'], 25)
		self.assertEqual(len(response.data['results']), 24)
		self.assertIsNotNone(response.data['next'])
		self.assertIn('avg_rating', response.data['results'][0])
		self.assertNotIn('reviews', response.data['results'][0])

	def test_catalog_caps_requested_page_size(self):
		farmer = User.objects.create_user(username='catalog-farmer', role='farmer')
		for index in range(50):
			Product.objects.create(
				farmer=farmer,
				name=f'Mango {index}',
				description='Fresh mangoes',
				price_per_unit='50.00',
			)

		response = self.client.get('/api/products/?page_size=1000')

		self.assertEqual(response.status_code, 200)
		self.assertEqual(len(response.data['results']), 48)


class ProductExperienceTests(APITestCase):
	def setUp(self):
		self.farmer = User.objects.create_user(username='experience-farmer', role='farmer')
		self.customer = User.objects.create_user(
			username='experience-customer',
			email='customer@example.com',
			role='customer',
		)
		self.product = Product.objects.create(
			farmer=self.farmer,
			name='Alphonso Mangoes',
			category='alphonso',
			description='Fresh mangoes',
			price_per_unit='50.00',
			stock=0,
		)

	def test_existing_products_default_to_fresh_mango_type(self):
		response = self.client.get(f'/api/products/{self.product.id}/')

		self.assertEqual(response.status_code, 200)
		self.assertEqual(response.data['product_type'], 'fresh_mango')

	def test_farmer_can_create_mango_pickle_by_jar(self):
		self.client.force_authenticate(user=self.farmer)

		response = self.client.post('/api/products/', {
			'name': 'Homemade Mango Pickle',
			'product_type': 'mango_pickle',
			'description': 'Mango, spices, oil. Store in a cool dry place.',
			'price_per_unit': '250.00',
			'unit': 'jar',
			'stock': 10,
			'min_order_qty': 1,
		}, format='json')

		self.assertEqual(response.status_code, 201, response.data)
		self.assertEqual(response.data['product_type'], 'mango_pickle')
		self.assertEqual(response.data['category'], '')
		self.assertEqual(response.data['unit'], 'jar')

	def test_fresh_mango_listing_requires_a_variety(self):
		self.client.force_authenticate(user=self.farmer)

		response = self.client.post('/api/products/', {
			'name': 'Uncategorized Fresh Mangoes',
			'product_type': 'fresh_mango',
			'category': '',
			'description': 'Fresh mangoes',
			'price_per_unit': '50.00',
			'unit': 'kg',
			'stock': 10,
			'min_order_qty': 1,
		}, format='json')

		self.assertEqual(response.status_code, 400)
		self.assertIn('category', response.data)

	def test_mango_pickle_requires_jar_or_pack_unit(self):
		self.client.force_authenticate(user=self.farmer)

		response = self.client.post('/api/products/', {
			'name': 'Mango Pickle',
			'product_type': 'mango_pickle',
			'description': 'Spicy mango pickle',
			'price_per_unit': '250.00',
			'unit': 'kg',
			'stock': 10,
			'min_order_qty': 1,
		}, format='json')

		self.assertEqual(response.status_code, 400)
		self.assertIn('unit', response.data)

	def test_catalog_can_filter_mango_pickles_by_product_type(self):
		pickle = Product.objects.create(
			farmer=self.farmer,
			name='Mango Pickle',
			product_type='mango_pickle',
			category='',
			description='Spicy pickle',
			price_per_unit='250.00',
			unit='jar',
		)

		response = self.client.get('/api/products/?product_type=mango_pickle')

		self.assertEqual(response.status_code, 200)
		self.assertEqual(response.data['count'], 1)
		self.assertEqual(response.data['results'][0]['id'], pickle.id)

	def test_detail_exposes_product_gallery(self):
		ProductImage.objects.create(
			product=self.product,
			image='products/gallery/sample.jpg',
		)

		response = self.client.get(f'/api/products/{self.product.id}/')

		self.assertEqual(response.status_code, 200)
		self.assertEqual(len(response.data['gallery']), 1)
		self.assertTrue(response.data['gallery'][0].endswith('/media/products/gallery/sample.jpg'))

	def test_farmer_can_upload_product_gallery_images(self):
		buffer = BytesIO()
		Image.new('RGB', (1, 1), color='orange').save(buffer, format='PNG')
		image_content = buffer.getvalue()
		uploads = [
			SimpleUploadedFile(f'mango-{index}.png', image_content, content_type='image/png')
			for index in range(2)
		]
		self.client.force_authenticate(user=self.farmer)

		with TemporaryDirectory() as media_root, override_settings(MEDIA_ROOT=media_root):
			response = self.client.post('/api/products/', {
				'name': 'Gallery Mangoes',
				'category': 'alphonso',
				'description': 'Fresh mangoes',
				'price_per_unit': '50.00',
				'unit': 'kg',
				'stock': 10,
				'min_order_qty': 1,
				'additional_images': uploads,
			}, format='multipart')

		self.assertEqual(response.status_code, 201, response.data)
		self.assertEqual(len(response.data['gallery']), 2)

	def test_only_customers_with_delivered_orders_can_review(self):
		self.client.force_authenticate(user=self.customer)
		url = f'/api/products/{self.product.id}/review/'

		unverified = self.client.post(url, {'rating': 5, 'comment': 'Fresh'}, format='json')
		self.assertEqual(unverified.status_code, 403)

		order = Order.objects.create(
			customer=self.customer,
			farmer=self.farmer,
			status='delivered',
			total_amount='50.00',
			delivery_address='Test orchard road',
			delivery_pincode='123456',
		)
		OrderItem.objects.create(
			order=order,
			product=self.product,
			product_name=self.product.name,
			quantity=1,
			price_per_unit=self.product.price_per_unit,
			unit=self.product.unit,
		)

		detail = self.client.get(f'/api/products/{self.product.id}/')
		self.assertTrue(detail.data['can_review'])
		created = self.client.post(url, {'rating': 5, 'comment': 'Fresh'}, format='json')

		self.assertEqual(created.status_code, 201)
		self.assertTrue(created.data['verified_purchase'])
		self.assertFalse(self.client.get(f'/api/products/{self.product.id}/').data['can_review'])

	@override_settings(
		EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
		EMAIL_HOST='smtp.example.com',
		DEFAULT_FROM_EMAIL='noreply@example.com',
	)
	def test_restock_alert_sends_email_when_product_returns_to_stock(self):
		self.client.force_authenticate(user=self.customer)
		url = f'/api/products/{self.product.id}/restock-alert/'

		subscribed = self.client.post(url, format='json')
		self.assertEqual(subscribed.status_code, 201)
		self.assertTrue(self.client.get(url).data['subscribed'])
		self.assertTrue(RestockAlert.objects.filter(product=self.product, customer=self.customer).exists())

		self.client.force_authenticate(user=self.farmer)
		restocked = self.client.patch(
			f'/api/products/{self.product.id}/',
			{'stock': 5},
			format='json',
		)

		self.assertEqual(restocked.status_code, 200)
		self.assertEqual(len(mail.outbox), 1)
		self.assertEqual(mail.outbox[0].to, [self.customer.email])
		self.assertFalse(RestockAlert.objects.filter(product=self.product, customer=self.customer).exists())

	@override_settings(EMAIL_HOST='')
	def test_restock_alert_is_not_created_without_email_delivery(self):
		self.client.force_authenticate(user=self.customer)

		response = self.client.post(f'/api/products/{self.product.id}/restock-alert/', format='json')

		self.assertEqual(response.status_code, 503)
		self.assertFalse(RestockAlert.objects.filter(product=self.product, customer=self.customer).exists())
