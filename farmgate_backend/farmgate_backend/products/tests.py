from django.test import TestCase
from rest_framework.request import Request
from rest_framework.test import APIRequestFactory, APITestCase

from accounts.models import User
from products.models import Product, ProductReview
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
