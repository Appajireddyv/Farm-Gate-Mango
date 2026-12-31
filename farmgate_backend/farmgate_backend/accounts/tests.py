from django.conf import settings
from django.core import mail
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APITestCase
from .models import User

from .otp_utils import send_otp_sms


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
        response = send_otp_sms('9876543210', '123456', email='farmer@example.com')

        self.assertEqual(response, {'debug_otp': '123456'})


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
