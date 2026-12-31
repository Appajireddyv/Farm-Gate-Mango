import re

from rest_framework import generics, permissions, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.views import TokenRefreshView
from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from farmgate_backend.auth_cookies import clear_auth_cookies, set_auth_cookies
from farmgate_backend.throttling import AuthRateThrottle
from .models import User, RegistrationOTP
from .serializers import (
    RegisterSerializer,
    UserSerializer,
    FarmerRegistrationDataSerializer,
    FarmerVerifyOTPSerializer,
    GoogleOAuthSerializer,
    LoginSerializer,
    PublicFarmerSerializer,
)
from .otp_utils import OTPDeliveryError, generate_otp, send_otp_sms
from .oauth_utils import verify_google_token


class CsrfProtectedMixin:
    @method_decorator(csrf_protect)
    def dispatch(self, *args, **kwargs):
        return super().dispatch(*args, **kwargs)


def _unique_username(base: str) -> str:
    username = base[:150]
    if not User.objects.filter(username=username).exists():
        return username
    counter = 1
    while True:
        candidate = f'{base[:140]}{counter}'
        if not User.objects.filter(username=candidate).exists():
            return candidate
        counter += 1


def _auth_response(user):
    refresh = RefreshToken.for_user(user)
    response = Response({'user': UserSerializer(user).data})
    set_auth_cookies(response, str(refresh.access_token), str(refresh))
    return response


class CsrfTokenView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @method_decorator(ensure_csrf_cookie)
    def get(self, request):
        response = Response({'csrfToken': get_token(request)})
        response['Cache-Control'] = 'no-store'
        return response


class LogoutView(CsrfProtectedMixin, APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        raw_refresh = request.COOKIES.get(settings.AUTH_REFRESH_COOKIE)
        if raw_refresh:
            try:
                RefreshToken(raw_refresh).blacklist()
            except TokenError:
                pass
        response = Response(status=status.HTTP_204_NO_CONTENT)
        clear_auth_cookies(response)
        return response


class CookieTokenRefreshView(CsrfProtectedMixin, TokenRefreshView):
    throttle_classes = [AuthRateThrottle]
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        raw_refresh = request.COOKIES.get(settings.AUTH_REFRESH_COOKIE)
        if not raw_refresh:
            return Response(
                {'detail': 'Refresh token is missing.'},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        serializer = self.get_serializer(data={'refresh': raw_refresh})
        try:
            serializer.is_valid(raise_exception=True)
        except TokenError:
            return Response(
                {'detail': 'Refresh token is invalid or expired. Please sign in again.'},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        data = serializer.validated_data
        response = Response({'detail': 'Session refreshed.'})
        set_auth_cookies(response, data['access'], data.get('refresh', raw_refresh))
        return response


class GoogleOAuthView(CsrfProtectedMixin, APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = GoogleOAuthSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            payload = verify_google_token(serializer.validated_data['credential'])
        except ValueError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        google_id = payload.get('sub')
        email = (payload.get('email') or '').strip().lower()
        if not google_id or not email:
            return Response(
                {'error': 'Google account must include a verified email.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not payload.get('email_verified'):
            return Response(
                {'error': 'Please verify your Google email before signing in.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = User.objects.filter(google_id=google_id).first()
        if user:
            return _auth_response(user)

        user = User.objects.filter(email__iexact=email).first()
        if user:
            if user.google_id and user.google_id != google_id:
                return Response(
                    {'error': 'This email is linked to a different Google account.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            user.google_id = google_id
            if not user.first_name and payload.get('given_name'):
                user.first_name = payload['given_name']
            if not user.last_name and payload.get('family_name'):
                user.last_name = payload['family_name']
            user.save()
            return _auth_response(user)

        base_username = email.split('@')[0].replace('.', '_')
        user = User(
            username=_unique_username(base_username),
            email=email,
            google_id=google_id,
            first_name=payload.get('given_name', ''),
            last_name=payload.get('family_name', ''),
            role='customer',
        )
        user.set_unusable_password()
        user.save()
        return _auth_response(user)


class RegisterView(CsrfProtectedMixin, generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        refresh = RefreshToken.for_user(user)
        response = Response(
            {'user': UserSerializer(user).data},
            status=status.HTTP_201_CREATED,
        )
        set_auth_cookies(response, str(refresh.access_token), str(refresh))
        return response


class FarmerSendOTPView(CsrfProtectedMixin, APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = FarmerRegistrationDataSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        phone = serializer.validated_data['phone']
        email = serializer.validated_data.get('email', '')
        otp = generate_otp()

        RegistrationOTP.objects.filter(phone=phone, is_used=False).update(is_used=True)
        registration_data = dict(serializer.validated_data)
        registration_data['password'] = make_password(registration_data['password'])
        otp_record = RegistrationOTP.objects.create(
            phone=phone,
            otp=make_password(otp),
            registration_data=registration_data,
        )

        try:
            extra = send_otp_sms(phone, otp, email=email)
        except OTPDeliveryError:
            otp_record.is_used = True
            otp_record.save(update_fields=['is_used'])
            return Response(
                {'error': 'OTP delivery is unavailable. Please try again later.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        response = {
            'message': 'OTP sent to your mobile number.',
            'phone': phone,
            'expires_in_seconds': 300,
        }
        response.update(extra)
        return Response(response, status=status.HTTP_200_OK)


class FarmerVerifyOTPView(CsrfProtectedMixin, APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = FarmerVerifyOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        phone = serializer.validated_data['phone']
        otp = serializer.validated_data['otp']

        with transaction.atomic():
            otp_record = (
                RegistrationOTP.objects.select_for_update()
                .filter(phone=phone, is_used=False)
                .order_by('-created_at')
                .first()
            )
            if not otp_record or not otp_record.is_valid():
                return Response(
                    {'error': 'OTP expired or not found. Please request a new one.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if not check_password(otp, otp_record.otp):
                otp_record.attempts += 1
                if otp_record.attempts >= 5:
                    otp_record.is_used = True
                otp_record.save(update_fields=['attempts', 'is_used'])
                return Response(
                    {'error': 'Invalid OTP. Please try again.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            data = dict(otp_record.registration_data)
            encoded_password = data.pop('password')
            data.pop('role', None)
            user = User(role='farmer', is_verified=True, **data)
            user.password = encoded_password
            user.save()

            otp_record.is_used = True
            otp_record.save(update_fields=['is_used'])

        refresh = RefreshToken.for_user(user)
        response = Response(
            {'user': UserSerializer(user).data},
            status=status.HTTP_201_CREATED,
        )
        set_auth_cookies(response, str(refresh.access_token), str(refresh))
        return response


class LoginView(CsrfProtectedMixin, APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        username_or_email = (
            serializer.validated_data.get('username')
            or serializer.validated_data.get('email')
        )
        password = serializer.validated_data['password']

        user = authenticate(username=username_or_email, password=password)
        if user is None and '@' in username_or_email:
            try:
                user_obj = User.objects.get(email__iexact=username_or_email)
            except User.DoesNotExist:
                user_obj = None
            if user_obj:
                user = authenticate(username=user_obj.username, password=password)

        if user:
            return _auth_response(user)

        return Response({'error': 'Invalid username/email or password.'}, status=status.HTTP_401_UNAUTHORIZED)


class ProfileView(generics.RetrieveUpdateAPIView):
    serializer_class = UserSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        return self.request.user


class FarmerDirectoryPagination(PageNumberPagination):
    page_size = 12
    page_size_query_param = 'page_size'
    max_page_size = 48


class FarmerListView(generics.ListAPIView):
    serializer_class = PublicFarmerSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = FarmerDirectoryPagination

    def get_queryset(self):
        return User.objects.filter(role='farmer').order_by('-created_at', 'id')


class FarmerDetailView(generics.RetrieveAPIView):
    serializer_class = PublicFarmerSerializer
    permission_classes = [permissions.AllowAny]
    queryset = User.objects.filter(role='farmer')


class FarmerDeliveryOptionsView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, pk):
        pincode = request.query_params.get('pincode', '')
        if not re.fullmatch(r'[1-9]\d{5}', pincode):
            return Response(
                {'pincode': ['Enter a valid six-digit Indian PIN.']},
                status=status.HTTP_400_BAD_REQUEST,
            )
        farmer = get_object_or_404(User, pk=pk, role='farmer')
        return Response(farmer.delivery_quote_for(pincode))
