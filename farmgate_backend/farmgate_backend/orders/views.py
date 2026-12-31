from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db import transaction
from rest_framework.exceptions import ValidationError
from .models import Order, OrderItem
from .serializers import OrderSerializer, OrderCreateSerializer, OrderStatusUpdateSerializer
from products.models import Product, RestockAlert
from products.services import send_restock_notifications
from accounts.models import User


class PlaceOrderView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        items_data = data['items']

        product_ids = [item['product_id'] for item in items_data]
        products = {
            product.id: product
            for product in Product.objects.select_for_update().filter(
                id__in=product_ids,
                is_available=True,
            )
        }

        missing = [pid for pid in product_ids if pid not in products]
        if missing:
            return Response(
                {'error': f'Products not found or unavailable: {missing}'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        farmer_ids = {p.farmer_id for p in products.values()}
        if len(farmer_ids) > 1:
            return Response(
                {'error': 'All items must be from the same farmer'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        for item in items_data:
            product = products[item['product_id']]
            qty = item['quantity']
            if qty < product.min_order_qty:
                return Response(
                    {
                        'error': (
                            f'Minimum order for {product.name} is '
                            f'{product.min_order_qty} {product.unit}.'
                        ),
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if product.stock < qty:
                return Response(
                    {'error': f'Insufficient stock for {product.name}.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        farmer = User.objects.select_for_update().get(id=farmer_ids.pop())
        delivery_quote = farmer.delivery_quote_for(data['delivery_pincode'])
        if not delivery_quote['configured']:
            return Response(
                {'delivery_pincode': ['This farmer has not configured delivery coverage yet.']},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not delivery_quote['available']:
            return Response(
                {'delivery_pincode': ['This farmer does not deliver to this PIN code.']},
                status=status.HTTP_400_BAD_REQUEST,
            )

        delivery_fee = delivery_quote['delivery_fee']
        estimated_delivery_days = delivery_quote['estimated_delivery_days']
        total = 0

        order = Order.objects.create(
            customer=request.user,
            farmer=farmer,
            total_amount=0,
            delivery_fee=delivery_fee,
            estimated_delivery_days=estimated_delivery_days,
            delivery_address=data['delivery_address'],
            delivery_pincode=data['delivery_pincode'],
            payment_method=data['payment_method'],
            notes=data.get('notes', ''),
        )

        for item in items_data:
            product = products[item['product_id']]
            qty = item['quantity']
            OrderItem.objects.create(
                order=order,
                product=product,
                product_name=product.name,
                quantity=qty,
                price_per_unit=product.price_per_unit,
                unit=product.unit,
            )
            total += qty * product.price_per_unit
            product.stock = max(0, product.stock - qty)
            product.save()

        order.total_amount = total + delivery_fee
        if data['payment_method'] == 'cod':
            order.payment_status = 'unpaid'
        order.save()

        return Response(OrderSerializer(order).data, status=status.HTTP_201_CREATED)


class CustomerOrdersView(generics.ListAPIView):
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Order.objects.filter(customer=self.request.user).select_related(
            'customer', 'farmer',
        ).prefetch_related('items').order_by('-created_at')


class FarmerOrdersView(generics.ListAPIView):
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Order.objects.filter(farmer=self.request.user).select_related(
            'customer', 'farmer',
        ).prefetch_related('items').order_by('-created_at')


class OrderDetailView(generics.RetrieveUpdateAPIView):
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_queryset(self):
        user = self.request.user
        if user.role == 'farmer':
            queryset = Order.objects.filter(farmer=user)
        else:
            queryset = Order.objects.filter(customer=user)
        return queryset.select_related('customer', 'farmer').prefetch_related('items')

    def patch(self, request, *args, **kwargs):
        order = self.get_object()
        serializer = OrderStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updates = serializer.validated_data
        old_status = order.status

        if 'status' in updates:
            new_status = updates['status']
            if request.user.role == 'customer':
                if new_status != 'cancelled':
                    raise ValidationError({'status': ['Customers can only cancel an order.']})
                if old_status not in ('pending', 'confirmed'):
                    raise ValidationError({'status': ['This order can no longer be cancelled.']})
            else:
                allowed = {
                    'pending': {'confirmed', 'cancelled'},
                    'confirmed': {'packed', 'cancelled'},
                    'packed': {'shipped', 'cancelled'},
                    'shipped': {'delivered'},
                    'delivered': set(),
                    'cancelled': set(),
                }
                if new_status not in allowed[old_status]:
                    raise ValidationError({
                        'status': [f'Cannot change order status from {old_status} to {new_status}.']
                    })

            if new_status == 'cancelled' and old_status != 'cancelled':
                with transaction.atomic():
                    order_items = list(
                        OrderItem.objects.select_for_update().filter(order_id=order.id)
                    )
                    for item in order_items:
                        if item.product_id:
                            product = Product.objects.select_for_update().get(pk=item.product_id)
                            was_unavailable = not product.is_available or product.stock == 0
                            product.stock += item.quantity
                            product.save(update_fields=['stock', 'updated_at'])
                            if (
                                was_unavailable
                                and product.is_available
                                and product.stock > 0
                                and RestockAlert.objects.filter(product=product).exists()
                            ):
                                transaction.on_commit(
                                    lambda product_id=product.pk: send_restock_notifications(product_id)
                                )
                    order.status = 'cancelled'
                    order.save(update_fields=['status', 'updated_at'])
                    return Response(OrderSerializer(order).data)

            order.status = new_status

        if 'payment_status' in updates:
            if request.user.role != 'farmer':
                raise ValidationError({'payment_status': ['Only the farmer can update payment status.']})
            order.payment_status = updates['payment_status']

        order.save()
        return Response(OrderSerializer(order).data)
