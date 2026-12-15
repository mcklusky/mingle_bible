from django.contrib import admin
from common.admin_base import ModelAdmin

from .models import Notification


@admin.register(Notification)
class NotificationAdmin(ModelAdmin):
    list_display = ["created_at", "user", "type", "title", "delivered_at", "sent_push", "sent_sms", "read_at"]
    list_filter = ["type", "sent_push", "sent_sms"]
    raw_id_fields = ["user"]
