from django.conf import settings
from rest_framework import generics, permissions, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from django.db.models import Avg, Q
from django.db.models import Exists, OuterRef, Prefetch
from django.shortcuts import get_object_or_404
from rest_framework.views import APIView
from .models import Product, ProductReview, RestockAlert
from .services import send_restock_notifications
from .serializers import (
    ProductSerializer,
    ProductListSerializer,
    ProductReviewSerializer,
    ProductReviewCreateSerializer,
    CATEGORY_CHOICES,
    PRODUCT_TYPE_CHOICES,
)

class ProductCatalogPagination(PageNumberPagination):
    page_size = 24
    page_size_query_param = 'page_size'
    max_page_size = 48


class IsFarmerOrReadOnly(permissions.BasePermission):
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return request.user.is_authenticated and request.user.role == 'farmer'


class IsProductOwnerOrReadOnly(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        return obj.farmer == request.user


class ProductListCreateView(generics.ListCreateAPIView):
    serializer_class = ProductListSerializer
    permission_classes = [IsFarmerOrReadOnly]
    pagination_class = ProductCatalogPagination

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return ProductSerializer
        return ProductListSerializer

    def get_queryset(self):
        qs = Product.objects.filter(is_available=True).select_related('farmer')
        category = self.request.query_params.get('category')
        product_type = self.request.query_params.get('product_type')
        farmer_id = self.request.query_params.get('farmer')
        search = self.request.query_params.get('search', '').strip()
        sort = self.request.query_params.get('sort', 'newest')
        if category is not None:
            if category not in CATEGORY_CHOICES:
                raise ValidationError({'category': ['Invalid category.']})
            qs = qs.filter(category=category)
        if product_type is not None:
            if product_type not in PRODUCT_TYPE_CHOICES:
                raise ValidationError({'product_type': ['Invalid product type.']})
            qs = qs.filter(product_type=product_type)
        if farmer_id is not None:
            try:
                farmer_pk = int(farmer_id)
            except (TypeError, ValueError):
                raise ValidationError({'farmer': ['Farmer id must be a positive integer.']})
            if farmer_pk < 1:
                raise ValidationError({'farmer': ['Farmer id must be a positive integer.']})
            qs = qs.filter(farmer_id=farmer_pk)
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(description__icontains=search)
                | Q(farmer__username__icontains=search)
                | Q(farmer__first_name__icontains=search)
                | Q(farmer__last_name__icontains=search)
            )
        qs = qs.annotate(avg_rating=Avg('reviews__rating'))
        sort_options = {
            'newest': '-created_at',
            'price_asc': 'price_per_unit',
            'price_desc': '-price_per_unit',
            'rating': '-avg_rating',
        }
        if sort not in sort_options:
            raise ValidationError({
                'sort': ['Invalid sort. Choose newest, price_asc, price_desc, or rating.']
            })
        return qs.order_by(sort_options[sort], '-created_at')

    def perform_create(self, serializer):
        serializer.save(farmer=self.request.user)


class ProductDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ProductSerializer
    permission_classes = [IsFarmerOrReadOnly, IsProductOwnerOrReadOnly]

    def get_queryset(self):
        from orders.models import OrderItem
        verified_orders = OrderItem.objects.filter(
            order__customer=OuterRef('customer_id'),
            order__status='delivered',
            product_id=OuterRef('product_id'),
        )
        reviews = ProductReview.objects.select_related('customer').annotate(
            verified_purchase=Exists(verified_orders),
        )
        return Product.objects.select_related('farmer').prefetch_related(
            Prefetch('reviews', queryset=reviews),
            'gallery_images',
        )

    def perform_update(self, serializer):
        was_unavailable = not serializer.instance.is_available or serializer.instance.stock == 0
        product = serializer.save()
        if was_unavailable and product.is_available and product.stock > 0:
            send_restock_notifications(product.pk)


class FarmerProductsView(generics.ListAPIView):
    serializer_class = ProductSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Product.objects.filter(farmer=self.request.user).select_related(
            'farmer',
        ).prefetch_related('reviews__customer', 'gallery_images').order_by('-created_at')


class ReviewCreateView(generics.CreateAPIView):
    serializer_class = ProductReviewSerializer
    permission_classes = [permissions.IsAuthenticated]

    def create(self, request, *args, **kwargs):
        if request.user.role != 'customer':
            return Response(
                {'error': 'Only customers can submit product reviews.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        input_serializer = ProductReviewCreateSerializer(data=request.data)
        input_serializer.is_valid(raise_exception=True)
        product = get_object_or_404(Product, pk=self.kwargs['pk'])
        if ProductReview.objects.filter(product=product, customer=request.user).exists():
            return Response(
                {'error': 'You have already reviewed this product.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        from orders.models import OrderItem
        if not OrderItem.objects.filter(
            order__customer=request.user,
            order__status='delivered',
            product=product,
        ).exists():
            return Response(
                {'error': 'A delivered order is required before reviewing this product.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        review = ProductReview.objects.create(
            product=product,
            customer=request.user,
            **input_serializer.validated_data,
        )
        return Response(
            ProductReviewSerializer(review, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )


class RestockAlertView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        product_available = Product.objects.filter(pk=pk, is_available=True).exists()
        return Response({
            'subscribed': RestockAlert.objects.filter(
                product_id=pk,
                customer=request.user,
            ).exists(),
            'available': bool(
                product_available and settings.EMAIL_HOST and request.user.email
            ),
        })

    def post(self, request, pk):
        if request.user.role != 'customer':
            return Response(
                {'error': 'Restock alerts are available to customer accounts only.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        product = get_object_or_404(Product, pk=pk, is_available=True)
        if product.stock > 0:
            return Response(
                {'error': 'This product is already in stock.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not request.user.email:
            return Response(
                {'error': 'Add an email address to your profile to receive restock alerts.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not settings.EMAIL_HOST:
            return Response(
                {'error': 'Email alerts are not configured yet. Please check back later.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        alert, created = RestockAlert.objects.get_or_create(
            product=product,
            customer=request.user,
        )
        return Response(
            {'detail': 'We will email you when this product is back in stock.'},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    def delete(self, request, pk):
        RestockAlert.objects.filter(product_id=pk, customer=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
