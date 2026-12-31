from django.core import mail
from django.test import TestCase, override_settings
from rest_framework.request import Request
from rest_framework.test import APIRequestFactory, APITestCase

from accounts.models import User
from orders.models import Order, OrderItem
from orders.serializers import OrderCreateSerializer, OrderSerializer
from orders.views import CustomerOrdersView
from products.models import Product, RestockAlert


class OrderSerializationQueryTests(TestCase):
	def test_customer_orders_serialization_uses_constant_queries(self):
		customer = User.objects.create_user(username='customer')
		farmer = User.objects.create_user(username='farmer', role='farmer')
		product = Product.objects.create(
			farmer=farmer,
			name='Mango',
			description='Fresh mangoes',
			price_per_unit='50.00',
		)
		for index in range(3):
			order = Order.objects.create(
				customer=customer,
				farmer=farmer,
				total_amount='50.00',
				delivery_address=f'{index} Orchard Road',
				delivery_pincode='123456',
			)
			OrderItem.objects.create(
				order=order,
				product=product,
				product_name=product.name,
				quantity=1,
				price_per_unit=product.price_per_unit,
				unit=product.unit,
			)

		request = Request(APIRequestFactory().get('/api/orders/customer/'))
		request.user = customer
		view = CustomerOrdersView()
		view.request = request
		queryset = view.get_queryset()

		with self.assertNumQueries(2):
			serialized = OrderSerializer(queryset, many=True).data

		self.assertEqual(len(serialized), 3)


class OrderStatusTests(APITestCase):
	def setUp(self):
		self.customer = User.objects.create_user(username='customer', role='customer')
		self.farmer = User.objects.create_user(username='farmer', role='farmer')
		self.product = Product.objects.create(
			farmer=self.farmer,
			name='Mango',
			description='Fresh mangoes',
			price_per_unit='50.00',
			stock=10,
		)
		self.order = Order.objects.create(
			customer=self.customer,
			farmer=self.farmer,
			total_amount='100.00',
			delivery_address='Test address',
			delivery_pincode='123456',
		)
		OrderItem.objects.create(
			order=self.order,
			product=self.product,
			product_name=self.product.name,
			quantity=2,
			price_per_unit=self.product.price_per_unit,
			unit=self.product.unit,
		)
		self.product.stock -= 2
		self.product.save(update_fields=['stock'])

	def test_customer_can_cancel_pending_order_and_stock_is_restored(self):
		self.client.force_authenticate(user=self.customer)
		response = self.client.patch(
			f'/api/orders/{self.order.id}/',
			{'status': 'cancelled'},
			format='json',
		)

		self.assertEqual(response.status_code, 200)
		self.order.refresh_from_db()
		self.product.refresh_from_db()
		self.assertEqual(self.order.status, 'cancelled')
		self.assertEqual(self.product.stock, 10)

	@override_settings(
		EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
		EMAIL_HOST='smtp.example.com',
		DEFAULT_FROM_EMAIL='noreply@example.com',
	)
	def test_cancellation_restock_notifies_subscribers_after_commit(self):
		self.customer.email = 'customer@example.com'
		self.customer.save(update_fields=['email'])
		self.product.stock = 0
		self.product.save(update_fields=['stock'])
		RestockAlert.objects.create(product=self.product, customer=self.customer)
		self.client.force_authenticate(user=self.customer)

		with self.captureOnCommitCallbacks(execute=True) as callbacks:
			response = self.client.patch(
				f'/api/orders/{self.order.id}/',
				{'status': 'cancelled'},
				format='json',
			)

		self.assertEqual(response.status_code, 200)
		self.assertEqual(len(callbacks), 1)
		self.assertEqual(len(mail.outbox), 1)
		self.assertEqual(mail.outbox[0].to, [self.customer.email])

	def test_customer_cannot_change_order_to_fulfillment_status(self):
		self.client.force_authenticate(user=self.customer)
		response = self.client.patch(
			f'/api/orders/{self.order.id}/',
			{'status': 'delivered'},
			format='json',
		)

		self.assertEqual(response.status_code, 400)
		self.order.refresh_from_db()
		self.assertEqual(self.order.status, 'pending')

	def test_farmer_cannot_skip_order_status(self):
		self.client.force_authenticate(user=self.farmer)
		response = self.client.patch(
			f'/api/orders/{self.order.id}/',
			{'status': 'delivered'},
			format='json',
		)

		self.assertEqual(response.status_code, 400)
		self.order.refresh_from_db()
		self.assertEqual(self.order.status, 'pending')

	def test_order_creation_rejects_unavailable_digital_payments(self):
		serializer = OrderCreateSerializer(data={
			'items': [{'product_id': self.product.id, 'quantity': 1}],
			'delivery_address': 'Test address',
			'delivery_pincode': '123456',
			'payment_method': 'upi',
		})

		self.assertFalse(serializer.is_valid())
		self.assertIn('payment_method', serializer.errors)


class DeliveryOrderTests(APITestCase):
    def setUp(self):
        self.customer = User.objects.create_user(username='delivery-customer', role='customer')
        self.farmer = User.objects.create_user(
            username='delivery-farmer',
            role='farmer',
            delivery_pincodes=['123456'],
            delivery_fee='12.50',
            estimated_delivery_days=2,
        )
        self.product = Product.objects.create(
            farmer=self.farmer,
            name='Mango',
            description='Fresh mangoes',
            price_per_unit='50.00',
            stock=10,
        )
        self.client.force_authenticate(user=self.customer)

    def place_order(self, pincode='123456'):
        return self.client.post('/api/orders/place/', {
            'items': [{'product_id': self.product.id, 'quantity': 2}],
            'delivery_address': 'Test delivery address',
            'delivery_pincode': pincode,
            'payment_method': 'cod',
        }, format='json')

    def test_order_applies_farmer_delivery_fee_and_saves_estimate(self):
        response = self.place_order()

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['delivery_fee'], '12.50')
        self.assertEqual(response.data['estimated_delivery_days'], 2)
        self.assertEqual(response.data['total_amount'], '112.50')

    def test_order_rejects_pin_outside_farmer_coverage_without_reserving_stock(self):
        response = self.place_order('654321')

        self.assertEqual(response.status_code, 400)
        self.assertIn('delivery_pincode', response.data)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 10)
        self.assertFalse(Order.objects.exists())

    def test_order_rejects_farmer_without_delivery_configuration(self):
        self.farmer.delivery_pincodes = []
        self.farmer.save(update_fields=['delivery_pincodes'])

        response = self.place_order()

        self.assertEqual(response.status_code, 400)
        self.assertIn('delivery_pincode', response.data)
        self.assertFalse(Order.objects.exists())
