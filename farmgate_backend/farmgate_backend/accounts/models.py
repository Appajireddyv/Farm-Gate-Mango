from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone
from datetime import timedelta


class User(AbstractUser):
    ROLE_CHOICES = [('farmer', 'Farmer'), ('customer', 'Customer')]
    role = models.CharField(max_length=10, choices=ROLE_CHOICES, default='customer')
    phone = models.CharField(max_length=15, blank=True)
    village = models.CharField(max_length=100, blank=True)
    district = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    profile_pic = models.ImageField(upload_to='profiles/', blank=True, null=True)
    bio = models.TextField(blank=True)
    delivery_pincodes = models.JSONField(default=list, blank=True)
    delivery_fee = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    estimated_delivery_days = models.PositiveSmallIntegerField(blank=True, null=True)
    is_verified = models.BooleanField(default=False)
    google_id = models.CharField(max_length=255, unique=True, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def delivery_quote_for(self, pincode):
        configured = bool(self.delivery_pincodes) and self.estimated_delivery_days is not None
        available = configured and pincode in self.delivery_pincodes
        return {
            'configured': configured,
            'available': available,
            'delivery_fee': self.delivery_fee if available else None,
            'estimated_delivery_days': self.estimated_delivery_days if available else None,
        }

    def __str__(self):
        return f"{self.username} ({self.role})"


class RegistrationOTP(models.Model):
    phone = models.CharField(max_length=15, db_index=True)
    otp = models.CharField(max_length=128)
    registration_data = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    is_used = models.BooleanField(default=False)
    attempts = models.PositiveSmallIntegerField(default=0)

    def save(self, *args, **kwargs):
        if not self.expires_at:
            self.expires_at = timezone.now() + timedelta(minutes=5)
        super().save(*args, **kwargs)

    def is_valid(self):
        return not self.is_used and timezone.now() < self.expires_at

    def __str__(self):
        return f"OTP for {self.phone}"
