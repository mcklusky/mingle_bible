from django.db import models


class InboundSMSReceipt(models.Model):
    """Small idempotency receipt. It deliberately stores no phone number or message body."""

    provider_id = models.CharField(max_length=100, unique=True)
    reply_text = models.CharField(max_length=480, blank=True)
    delivery_started_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

