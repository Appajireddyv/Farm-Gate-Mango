import re

from rest_framework import serializers
from .models import User
from farmgate_backend.serializers_base import StrictModelSerializer, StrictSerializer, strip_string_fields

PHONE_RE = re.compile(r'^\d{10}$')
PINCODE_RE = re.compile(r'^[1-9]\d{5}$')
PASSWORD_MAX_LENGTH = 128


class FarmerRegistrationDataSerializer(StrictSerializer):
    username = serializers.CharField(max_length=150, min_length=3)
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, min_length=8, max_length=PASSWORD_MAX_LENGTH)
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=15)
    village = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')
    district = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')
    state = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')
    role = serializers.CharField(required=False, write_only=True)

    def validate(self, attrs):
        return strip_string_fields(attrs)

    def validate_phone(self, value):
        phone = re.sub(r'\D', '', value)[-10:]
        if not PHONE_RE.match(phone):
            raise serializers.ValidationError('Enter a valid 10-digit mobile number.')
        if User.objects.filter(phone=phone).exists():
            raise serializers.ValidationError('This phone number is already registered.')
        return phone

    def validate_username(self, value):
        value = value.strip()
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError('This username is already taken.')
        return value

    def validate_email(self, value):
        return value.strip().lower()


class FarmerVerifyOTPSerializer(StrictSerializer):
    phone = serializers.CharField(max_length=15)
    otp = serializers.CharField(min_length=6, max_length=6)
    role = serializers.CharField(required=False, write_only=True)

    def validate_phone(self, value):
        phone = re.sub(r'\D', '', value)[-10:]
        if not PHONE_RE.match(phone):
            raise serializers.ValidationError('Enter a valid 10-digit mobile number.')
        return phone

    def validate_otp(self, value):
        if not value.isdigit():
            raise serializers.ValidationError('OTP must be 6 digits.')
        return value


class RegisterSerializer(StrictModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8, max_length=PASSWORD_MAX_LENGTH)
    role = serializers.ChoiceField(choices=['customer'], default='customer', required=False)
    phone = serializers.CharField(max_length=15, required=False, allow_blank=True, default='')
    bio = serializers.CharField(max_length=1000, required=False, allow_blank=True, default='')

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'password', 'first_name', 'last_name',
            'role', 'phone', 'village', 'district', 'state', 'bio',
        ]
        read_only_fields = ['id']

    def validate(self, attrs):
        attrs = strip_string_fields(attrs)
        if attrs.get('role') == 'farmer':
            raise serializers.ValidationError(
                {'role': ['Farmer registration requires phone OTP verification.']}
            )
        phone = attrs.get('phone', '')
        if phone:
            normalized = re.sub(r'\D', '', phone)[-10:]
            if normalized and not PHONE_RE.match(normalized):
                raise serializers.ValidationError(
                    {'phone': ['Enter a valid 10-digit mobile number.']}
                )
            attrs['phone'] = normalized
        if attrs.get('email'):
            attrs['email'] = attrs['email'].strip().lower()
        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user


class GoogleOAuthSerializer(StrictSerializer):
    credential = serializers.CharField(min_length=100, max_length=10000)


class LoginSerializer(StrictSerializer):
    username = serializers.CharField(max_length=150, required=False, allow_blank=True)
    email = serializers.EmailField(max_length=254, required=False, allow_blank=True)
    password = serializers.CharField(
        write_only=True, min_length=1, max_length=PASSWORD_MAX_LENGTH,
    )

    def validate(self, attrs):
        attrs = strip_string_fields(attrs)
        username = attrs.get('username', '')
        email = attrs.get('email', '')
        if not username and not email:
            raise serializers.ValidationError(
                {'non_field_errors': ['Username or email is required.']}
            )
        if username and email:
            raise serializers.ValidationError(
                {'non_field_errors': ['Provide either username or email, not both.']}
            )
        if email:
            attrs['email'] = email.lower()
        return attrs


class DeliveryPincodesField(serializers.Field):
    def to_internal_value(self, data):
        if isinstance(data, str):
            pincodes = data.split(',')
        elif isinstance(data, list):
            pincodes = data
        else:
            raise serializers.ValidationError('Enter comma-separated PIN codes.')

        normalized = []
        for value in pincodes:
            if not isinstance(value, str):
                raise serializers.ValidationError('Each PIN code must contain six digits.')
            pincode = value.strip()
            if not pincode:
                continue
            if not PINCODE_RE.fullmatch(pincode):
                raise serializers.ValidationError('Each PIN code must be a valid six-digit Indian PIN.')
            if pincode not in normalized:
                normalized.append(pincode)
        if len(normalized) > 100:
            raise serializers.ValidationError('You can configure up to 100 PIN codes.')
        return normalized

    def to_representation(self, value):
        return value or []


class EstimatedDeliveryDaysField(serializers.IntegerField):
    def to_internal_value(self, data):
        if data == '':
            return None
        return super().to_internal_value(data)


class UserSerializer(StrictModelSerializer):
    delivery_pincodes = DeliveryPincodesField(required=False)
    delivery_fee = serializers.DecimalField(
        max_digits=8, decimal_places=2, min_value=0, required=False,
    )
    estimated_delivery_days = EstimatedDeliveryDaysField(
        min_value=1, required=False, allow_null=True,
    )

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name', 'role', 'phone',
            'village', 'district', 'state', 'bio', 'profile_pic', 'is_verified',
            'delivery_pincodes', 'delivery_fee', 'estimated_delivery_days', 'created_at',
        ]
        read_only_fields = ['id', 'created_at', 'is_verified', 'role', 'username']

    def validate(self, attrs):
        attrs = strip_string_fields(attrs)
        delivery_fields = {'delivery_pincodes', 'delivery_fee', 'estimated_delivery_days'}
        if self.instance.role != 'farmer' and delivery_fields.intersection(attrs):
            raise serializers.ValidationError(
                {'delivery_pincodes': ['Only farmers can configure delivery settings.']}
            )
        if self.instance.role == 'farmer':
            pincodes = attrs.get('delivery_pincodes', self.instance.delivery_pincodes)
            estimated_days = attrs.get(
                'estimated_delivery_days',
                self.instance.estimated_delivery_days,
            )
            if pincodes and estimated_days is None:
                raise serializers.ValidationError({
                    'estimated_delivery_days': [
                        'Set an estimated delivery time before enabling PIN coverage.'
                    ]
                })
        if attrs.get('email'):
            email = attrs['email'].strip().lower()
            if User.objects.filter(email__iexact=email).exclude(pk=self.instance.pk).exists():
                raise serializers.ValidationError({'email': ['This email is already in use.']})
            attrs['email'] = email
        return attrs


class PublicFarmerSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            'id', 'username', 'first_name', 'last_name', 'village', 'district',
            'state', 'bio', 'profile_pic', 'is_verified',
        ]
