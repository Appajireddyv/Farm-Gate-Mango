from decimal import Decimal

from django.conf import settings
from rest_framework import serializers
from .models import Product, ProductImage, ProductReview
from farmgate_backend.serializers_base import StrictModelSerializer, StrictSerializer, strip_string_fields

CATEGORY_CHOICES = [choice[0] for choice in Product.CATEGORY_CHOICES]
PRODUCT_TYPE_CHOICES = [choice[0] for choice in Product.PRODUCT_TYPE_CHOICES]
UNIT_CHOICES = [choice[0] for choice in Product.UNIT_CHOICES]


def absolute_media_url(path, context):
    if not path:
        return None
    request = context.get('request')
    if request is not None:
        return request.build_absolute_uri(path)
    if settings.MEDIA_BASE_URL:
        return f'{settings.MEDIA_BASE_URL.rstrip("/")}/{path.lstrip("/")}'
    return path


class ProductReviewSerializer(StrictModelSerializer):
    customer_name = serializers.SerializerMethodField()
    verified_purchase = serializers.SerializerMethodField()

    class Meta:
        model = ProductReview
        fields = [
            'id', 'customer', 'customer_name', 'rating', 'comment',
            'photo', 'verified_purchase', 'created_at',
        ]
        read_only_fields = ['customer', 'verified_purchase']

    def get_customer_name(self, obj):
        return obj.customer.get_full_name() or obj.customer.username

    def get_verified_purchase(self, obj):
        if hasattr(obj, 'verified_purchase'):
            return bool(obj.verified_purchase)
        from orders.models import OrderItem
        return OrderItem.objects.filter(
            order__customer=obj.customer,
            order__status='delivered',
            product=obj.product,
        ).exists()

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data['photo'] = absolute_media_url(data.get('photo'), self.context)
        return data

    def validate(self, attrs):
        attrs = strip_string_fields(attrs)
        return attrs


class ProductReviewCreateSerializer(StrictSerializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(min_length=1, max_length=2000)
    photo = serializers.ImageField(required=False, allow_null=True)

    def validate_photo(self, value):
        if value and value.size > 5 * 1024 * 1024:
            raise serializers.ValidationError('Review photos must be 5 MB or smaller.')
        return value

    def validate(self, attrs):
        return strip_string_fields(attrs)


class ProductSerializer(StrictModelSerializer):
    farmer_name = serializers.SerializerMethodField()
    farmer_village = serializers.SerializerMethodField()
    reviews = ProductReviewSerializer(many=True, read_only=True)
    avg_rating = serializers.SerializerMethodField()
    gallery = serializers.SerializerMethodField()
    can_review = serializers.SerializerMethodField()
    additional_images = serializers.ListField(
        child=serializers.ImageField(),
        required=False,
        write_only=True,
        max_length=5,
    )
    product_type = serializers.ChoiceField(choices=PRODUCT_TYPE_CHOICES, required=False)
    category = serializers.ChoiceField(
        choices=CATEGORY_CHOICES,
        required=False,
        allow_blank=True,
    )
    unit = serializers.ChoiceField(choices=UNIT_CHOICES)
    name = serializers.CharField(max_length=200)
    description = serializers.CharField(max_length=5000)
    price_per_unit = serializers.DecimalField(
        max_digits=8, decimal_places=2, min_value=Decimal('0.01'),
    )
    stock = serializers.IntegerField(min_value=0, max_value=1_000_000)
    min_order_qty = serializers.IntegerField(min_value=1, max_value=10_000)

    class Meta:
        model = Product
        fields = [
            'id', 'farmer', 'farmer_name', 'farmer_village', 'name', 'product_type',
            'category', 'description', 'price_per_unit', 'unit', 'stock', 'image',
            'is_organic', 'is_available', 'min_order_qty', 'harvest_date', 'gallery',
            'additional_images', 'can_review', 'reviews', 'avg_rating', 'created_at',
        ]
        read_only_fields = ['farmer']

    def create(self, validated_data):
        images = validated_data.pop('additional_images', [])
        product = super().create(validated_data)
        for image in images:
            ProductImage.objects.create(product=product, image=image)
        return product

    def update(self, instance, validated_data):
        images = validated_data.pop('additional_images', [])
        product = super().update(instance, validated_data)
        for image in images:
            ProductImage.objects.create(product=product, image=image)
        return product

    def validate(self, attrs):
        attrs = strip_string_fields(attrs)
        product_type = attrs.get(
            'product_type',
            self.instance.product_type if self.instance else 'fresh_mango',
        )
        category = attrs.get(
            'category',
            self.instance.category if self.instance else 'other',
        )
        unit = attrs.get('unit', self.instance.unit if self.instance else 'kg')
        if product_type == 'mango_pickle':
            attrs['category'] = ''
            if unit not in {'jar', 'pack'}:
                raise serializers.ValidationError({
                    'unit': ['Mango pickles must be listed by jar or pack.']
                })
        elif not category:
            raise serializers.ValidationError({
                'category': ['Choose a mango variety for fresh mango products.']
            })
        elif unit not in {'kg', 'box', 'dozen', 'piece'}:
            raise serializers.ValidationError({
                'unit': ['Fresh mangoes must be listed by kg, box, dozen, or piece.']
            })
        return attrs

    def validate_additional_images(self, images):
        existing_count = self.instance.gallery_images.count() if self.instance else 0
        if existing_count + len(images) > 5:
            raise serializers.ValidationError('A product can have at most 5 additional gallery photos.')
        if any(image.size > 5 * 1024 * 1024 for image in images):
            raise serializers.ValidationError('Gallery photos must be 5 MB or smaller.')
        return images

    def get_farmer_name(self, obj):
        return obj.farmer.get_full_name() or obj.farmer.username

    def get_farmer_village(self, obj):
        return f"{obj.farmer.village}, {obj.farmer.district}" if obj.farmer.village else ""

    def get_avg_rating(self, obj):
        ratings = [review.rating for review in obj.reviews.all()]
        return round(sum(ratings) / len(ratings), 1) if ratings else None

    def get_gallery(self, obj):
        return [
            absolute_media_url(image.image.url, self.context)
            for image in obj.gallery_images.all()
        ]

    def get_can_review(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated or user.role != 'customer':
            return False
        if obj.reviews.filter(customer=user).exists():
            return False
        from orders.models import OrderItem
        return OrderItem.objects.filter(
            order__customer=user,
            order__status='delivered',
            product=obj,
        ).exists()

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data['image'] = absolute_media_url(data.get('image'), self.context)
        return data


class ProductListSerializer(ProductSerializer):
    class Meta(ProductSerializer.Meta):
        fields = [
            field for field in ProductSerializer.Meta.fields
            if field not in {'reviews', 'gallery', 'additional_images', 'can_review'}
        ]

    def get_avg_rating(self, obj):
        if hasattr(obj, 'avg_rating'):
            return round(obj.avg_rating, 1) if obj.avg_rating is not None else None
        return super().get_avg_rating(obj)
