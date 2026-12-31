from rest_framework import generics, permissions, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from django.db.models import Avg, Q
from .models import Product, ProductReview
from .serializers import (
    ProductSerializer,
    ProductListSerializer,
    ProductReviewSerializer,
    ProductReviewCreateSerializer,
    CATEGORY_CHOICES,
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

    def get_queryset(self):
        qs = Product.objects.filter(is_available=True).select_related('farmer')
        category = self.request.query_params.get('category')
        farmer_id = self.request.query_params.get('farmer')
        search = self.request.query_params.get('search', '').strip()
        sort = self.request.query_params.get('sort', 'newest')
        if category is not None:
            if category not in CATEGORY_CHOICES:
                raise ValidationError({'category': ['Invalid category.']})
            qs = qs.filter(category=category)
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
        return Product.objects.select_related('farmer').prefetch_related('reviews__customer')


class FarmerProductsView(generics.ListAPIView):
    serializer_class = ProductSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Product.objects.filter(farmer=self.request.user).select_related(
            'farmer',
        ).prefetch_related('reviews__customer').order_by('-created_at')


class ReviewCreateView(generics.CreateAPIView):
    serializer_class = ProductReviewSerializer
    permission_classes = [permissions.IsAuthenticated]

    def create(self, request, *args, **kwargs):
        input_serializer = ProductReviewCreateSerializer(data=request.data)
        input_serializer.is_valid(raise_exception=True)
        product = Product.objects.get(pk=self.kwargs['pk'])
        if ProductReview.objects.filter(product=product, customer=request.user).exists():
            return Response(
                {'error': 'You have already reviewed this product.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        review = ProductReview.objects.create(
            product=product,
            customer=request.user,
            **input_serializer.validated_data,
        )
        return Response(
            ProductReviewSerializer(review).data,
            status=status.HTTP_201_CREATED,
        )
