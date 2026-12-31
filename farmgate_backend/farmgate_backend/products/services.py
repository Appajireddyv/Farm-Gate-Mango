import logging
import smtplib

from django.conf import settings
from django.core.mail import send_mail

from .models import Product, RestockAlert

logger = logging.getLogger(__name__)


def send_restock_notifications(product_id):
    product = Product.objects.filter(
        pk=product_id,
        is_available=True,
        stock__gt=0,
    ).first()
    if product is None:
        return

    alerts = list(RestockAlert.objects.filter(product=product).select_related('customer'))
    if not alerts:
        return
    if not settings.EMAIL_HOST:
        logger.error('Cannot send restock alerts: EMAIL_HOST is not configured.')
        return

    for alert in alerts:
        safe_name = product.name.replace('\r', ' ').replace('\n', ' ')
        try:
            sent = send_mail(
                subject=f'{safe_name} is back in stock',
                message=(
                    f'{product.name} is available again on Farm 2 Door. '
                    'Visit the product page to place your order.'
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[alert.customer.email],
                fail_silently=False,
            )
        except (OSError, smtplib.SMTPException):
            logger.exception('Could not send restock alert %s.', alert.pk)
            continue
        if sent:
            alert.delete()
        else:
            logger.error('Email backend did not send restock alert %s.', alert.pk)
