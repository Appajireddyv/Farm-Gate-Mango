import os
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core import mail
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient, APITestCase
from .models import RegistrationOTP, User

from .otp_utils import OTPDeliveryError, send_otp_sms
from farmgate_backend.database import get_databases


class DatabaseTLSConfigurationTests(SimpleTestCase):
    def test_remote_postgres_url_requires_full_certificate_verification(self):
        environment = {
            'DATABASE_URL': 'postgres://test-user:test-password@db.example:5432/farmgate',
            'USE_SQLITE': '',
            'DEBUG': 'true',
            'DB_SSLROOTCERT': r'C:\certs\provider-ca.crt',
        }

        with patch.dict(os.environ, environment):
            database = get_databases(Path('.'))['default']

        self.assertEqual(database['OPTIONS']['sslmode'], 'verify-full')
        self.assertEqual(database['OPTIONS']['sslrootcert'], r'C:\certs\provider-ca.crt')

    def test_local_postgres_does_not_require_tls(self):
        environment = {
            'DATABASE_URL': '',
            'USE_SQLITE': '',
            'DEBUG': 'false',
            'DB_HOST': '127.0.0.1',
            'DB_SSLROOTCERT': '',
        }

        with patch.dict(os.environ, environment):
            database = get_databases(Path('.'))['default']

        self.assertNotIn('sslmode', database['OPTIONS'])

    def test_remote_postgres_host_requires_full_certificate_verification(self):
        environment = {
            'DATABASE_URL': '',
            'USE_SQLITE': '',
            'DB_HOST': 'postgres.example',
            'DB_SSLROOTCERT': '',
        }

        with patch.dict(os.environ, environment):
            database = get_databases(Path('.'))['default']

        self.assertEqual(database['OPTIONS']['sslmode'], 'verify-full')


class LoadConfigurationTests(SimpleTestCase):
    def test_throttle_defaults_allow_large_burst_requests(self):
        rates = settings.REST_FRAMEWORK['DEFAULT_THROTTLE_RATES']
        anon_rate = int(rates['anon'].split('/')[0])
        user_rate = int(rates['user'].split('/')[0])

        self.assertGreaterEqual(anon_rate, 100)
        self.assertGreaterEqual(user_rate, 100)


class OTPUtilsTests(TestCase):
    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
        EMAIL_HOST='smtp.example.com',
        EMAIL_HOST_USER='noreply@example.com',
        DEFAULT_FROM_EMAIL='noreply@example.com',
    )
    def test_send_otp_sms_sends_email_when_configured(self):
        response = send_otp_sms('9876543210', '123456', email='farmer@example.com')

        self.assertEqual(response, {})
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('123456', mail.outbox[0].body)

    @override_settings(
        DEBUG=False,
        EMAIL_BACKEND='django.core.mail.backends.smtp.EmailBackend',
        EMAIL_HOST='',
        EMAIL_HOST_USER='',
        DEFAULT_FROM_EMAIL='noreply@example.com',
        OTP_FALLBACK_TO_RESPONSE=True,
    )
    def test_send_otp_sms_returns_debug_code_when_email_is_unavailable(self):
        with self.assertRaises(OTPDeliveryError):
            send_otp_sms('9876543210', '123456', email='farmer@example.com')

    @override_settings(
        DEBUG=True,
        EMAIL_BACKEND='django.core.mail.backends.smtp.EmailBackend',
        EMAIL_HOST='',
        DEFAULT_FROM_EMAIL='noreply@example.com',
        OTP_FALLBACK_TO_RESPONSE=True,
    )
    def test_debug_otp_response_requires_explicit_development_opt_in(self):
        response = send_otp_sms('9876543210', '123456', email='farmer@example.com')

        self.assertEqual(response, {'debug_otp': '123456'})

    @override_settings(
        DEBUG=False,
        EMAIL_BACKEND='django.core.mail.backends.smtp.EmailBackend',
        EMAIL_HOST='',
        DEFAULT_FROM_EMAIL='noreply@example.com',
        OTP_FALLBACK_TO_RESPONSE=False,
    )
    def test_otp_send_endpoint_never_returns_code_when_delivery_is_unavailable(self):
        response = self.client.post('/api/auth/farmer/send-otp/', {
            'username': 'newfarmer',
            'email': 'farmer@example.com',
            'password': 'long-secure-password',
            'first_name': 'New',
            'last_name': 'Farmer',
            'phone': '9876543210',
        }, format='json')

        self.assertEqual(response.status_code, 503)
        self.assertNotIn('debug_otp', response.data)
        self.assertTrue(
            RegistrationOTP.objects.filter(phone='9876543210', is_used=True).exists()
        )

    @override_settings(
        DEBUG=True,
        EMAIL_BACKEND='django.core.mail.backends.smtp.EmailBackend',
        EMAIL_HOST='',
        DEFAULT_FROM_EMAIL='noreply@example.com',
        OTP_FALLBACK_TO_RESPONSE=True,
    )
    def test_farmer_registration_uses_hashed_otp_and_password(self):
        registration = {
            'username': 'newfarmer',
            'email': 'farmer@example.com',
            'password': 'long-secure-password',
            'first_name': 'New',
            'last_name': 'Farmer',
            'phone': '9876543210',
        }
        send_response = self.client.post(
            '/api/auth/farmer/send-otp/',
            registration,
            format='json',
        )

        self.assertEqual(send_response.status_code, 200)
        code = send_response.data['debug_otp']
        record = RegistrationOTP.objects.get(phone='9876543210')
        self.assertNotEqual(record.otp, code)
        self.assertNotEqual(record.registration_data['password'], registration['password'])

        verify_response = self.client.post('/api/auth/farmer/verify-otp/', {
            'phone': '9876543210',
            'otp': code,
        }, format='json')

        self.assertEqual(verify_response.status_code, 201)
        farmer = User.objects.get(username='newfarmer')
        self.assertTrue(farmer.check_password(registration['password']))

    def test_invalid_otp_attempts_are_limited(self):
        record = RegistrationOTP.objects.create(
            phone='9876543210',
            otp=make_password('123456'),
            registration_data={},
        )

        for _ in range(5):
            response = self.client.post('/api/auth/farmer/verify-otp/', {
                'phone': '9876543210',
                'otp': '000000',
            }, format='json')
            self.assertEqual(response.status_code, 400)

        record.refresh_from_db()
        self.assertEqual(record.attempts, 5)
        self.assertTrue(record.is_used)


class PublicFarmerDirectoryTests(APITestCase):
    def test_public_directory_does_not_expose_email_or_phone(self):
        User.objects.create_user(
            username='public-farmer',
            email='private@example.com',
            phone='9876543210',
            role='farmer',
            village='Mango Village',
        )

        response = self.client.get('/api/auth/farmers/')

        self.assertEqual(response.status_code, 200)
        farmer_data = response.data['results'][0]
        self.assertEqual(farmer_data['village'], 'Mango Village')
        self.assertNotIn('email', farmer_data)
        self.assertNotIn('phone', farmer_data)

    def test_public_farmer_detail_does_not_expose_contact_details(self):
        farmer = User.objects.create_user(
            username='public-farmer-detail',
            email='private@example.com',
            phone='9876543210',
            role='farmer',
        )

        response = self.client.get(f'/api/auth/farmers/{farmer.id}/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['id'], farmer.id)
        self.assertNotIn('email', response.data)
        self.assertNotIn('phone', response.data)

    def test_public_farmer_directory_is_paginated(self):
        User.objects.create_user(username='public-farmer', role='farmer')

        response = self.client.get('/api/auth/farmers/?page_size=1000')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 1)
        self.assertEqual(len(response.data['results']), 1)


class ProfileUpdateTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='profile-user',
            email='old@example.com',
            password='test-password',
            first_name='Profile',
        )

    def test_profile_owner_can_update_editable_details(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.patch('/api/auth/profile/', {
            'first_name': 'Updated',
            'email': 'updated@example.com',
            'phone': '9876543210',
            'district': 'Krishna',
        }, format='json')

        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.first_name, 'Updated')
        self.assertEqual(self.user.email, 'updated@example.com')
        self.assertEqual(self.user.phone, '9876543210')
        self.assertEqual(self.user.district, 'Krishna')

    def test_profile_email_must_be_unique(self):
        User.objects.create_user(username='other-user', email='used@example.com')
        self.client.force_authenticate(user=self.user)
        response = self.client.patch('/api/auth/profile/', {
            'email': 'used@example.com',
        }, format='json')

        self.assertEqual(response.status_code, 400)


class FarmerDeliverySettingsTests(APITestCase):
    def setUp(self):
        self.farmer = User.objects.create_user(
            username='delivery-farmer',
            role='farmer',
            delivery_pincodes=['123456', '654321'],
            delivery_fee='20.00',
            estimated_delivery_days=3,
        )

    def test_farmer_can_configure_delivery_from_profile(self):
        self.client.force_authenticate(user=self.farmer)

        response = self.client.patch('/api/auth/profile/', {
            'delivery_pincodes': '123456, 654321',
            'delivery_fee': '15.50',
            'estimated_delivery_days': '2',
        }, format='multipart')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['delivery_pincodes'], ['123456', '654321'])
        self.assertEqual(response.data['delivery_fee'], '15.50')
        self.assertEqual(response.data['estimated_delivery_days'], 2)

    def test_farmer_cannot_enable_coverage_without_delivery_estimate(self):
        self.client.force_authenticate(user=self.farmer)

        response = self.client.patch('/api/auth/profile/', {
            'delivery_pincodes': '111111',
            'estimated_delivery_days': '',
        }, format='multipart')

        self.assertEqual(response.status_code, 400)
        self.assertIn('estimated_delivery_days', response.data)

    def test_customers_cannot_update_farmer_delivery_settings(self):
        customer = User.objects.create_user(username='delivery-customer', role='customer')
        self.client.force_authenticate(user=customer)

        response = self.client.patch('/api/auth/profile/', {
            'delivery_pincodes': '123456',
        }, format='multipart')

        self.assertEqual(response.status_code, 400)

    def test_public_delivery_check_returns_quote_without_exposing_coverage_list(self):
        response = self.client.get(
            f'/api/auth/farmers/{self.farmer.id}/delivery/?pincode=123456'
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['configured'])
        self.assertTrue(response.data['available'])
        self.assertEqual(str(response.data['delivery_fee']), '20.00')
        self.assertEqual(response.data['estimated_delivery_days'], 3)

    def test_public_delivery_check_reports_unserviceable_pin(self):
        response = self.client.get(
            f'/api/auth/farmers/{self.farmer.id}/delivery/?pincode=111111'
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data['available'])
        self.assertIsNone(response.data['delivery_fee'])


class HttpOnlyAuthCookieTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='cookie-user',
            email='cookie@example.com',
            password='strong-test-password',
        )
        self.client = APIClient(enforce_csrf_checks=True)
        csrf_response = self.client.get('/api/auth/csrf/')
        self.csrf_token = csrf_response.data['csrfToken']

    @override_settings(AUTH_COOKIE_SECURE=True, AUTH_COOKIE_SAMESITE='None')
    def test_login_refresh_and_logout_use_http_only_cookies(self):
        login = self.client.post(
            '/api/auth/login/',
            {'username': 'cookie-user', 'password': 'strong-test-password'},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf_token,
            HTTP_ORIGIN='http://localhost:5173',
        )

        self.assertEqual(login.status_code, 200)
        self.assertIn('user', login.data)
        self.assertNotIn('access', login.data)
        self.assertNotIn('refresh', login.data)
        self.assertTrue(login.cookies[settings.AUTH_ACCESS_COOKIE]['httponly'])
        self.assertTrue(login.cookies[settings.AUTH_REFRESH_COOKIE]['httponly'])
        self.assertTrue(login.cookies[settings.AUTH_ACCESS_COOKIE]['secure'])
        self.assertEqual(login.cookies[settings.AUTH_ACCESS_COOKIE]['samesite'], 'None')
        self.assertEqual(self.client.get('/api/auth/profile/').status_code, 200)

        refresh = self.client.post(
            '/api/auth/token/refresh/',
            {},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf_token,
            HTTP_ORIGIN='http://localhost:5173',
        )
        self.assertEqual(refresh.status_code, 200)
        self.assertNotIn('access', refresh.data)
        self.assertTrue(refresh.cookies[settings.AUTH_REFRESH_COOKIE]['httponly'])

        logout = self.client.post(
            '/api/auth/logout/',
            {},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf_token,
            HTTP_ORIGIN='http://localhost:5173',
        )
        self.assertEqual(logout.status_code, 204)
        self.assertEqual(self.client.get('/api/auth/profile/').status_code, 401)

        rejected_refresh = APIClient().post(
            '/api/auth/token/refresh/',
            {},
            format='json',
            HTTP_COOKIE=f'{settings.AUTH_REFRESH_COOKIE}={refresh.cookies[settings.AUTH_REFRESH_COOKIE].value}',
        )
        self.assertEqual(rejected_refresh.status_code, 401)

    def test_cookie_authenticated_mutation_requires_csrf_token(self):
        login = self.client.post(
            '/api/auth/login/',
            {'username': 'cookie-user', 'password': 'strong-test-password'},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf_token,
            HTTP_ORIGIN='http://localhost:5173',
        )
        self.assertEqual(login.status_code, 200)

        rejected = self.client.patch(
            '/api/auth/profile/',
            {'first_name': 'Rejected'},
            format='json',
        )
        self.assertEqual(rejected.status_code, 403)

        accepted = self.client.patch(
            '/api/auth/profile/',
            {'first_name': 'Accepted'},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf_token,
            HTTP_ORIGIN='http://localhost:5173',
        )
        self.assertEqual(accepted.status_code, 200)
