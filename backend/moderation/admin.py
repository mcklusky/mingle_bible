from django.contrib import admin
from common.admin_base import ModelAdmin

from .models import AuditLog, Feedback, Report


@admin.register(AuditLog)
class AuditLogAdmin(ModelAdmin):
    list_display = ["created_at", "actor", "action", "object_type", "object_id"]
    list_filter = ["action", "object_type"]

    # Audit entries are read-only, even for superusers.
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Report)
class ReportAdmin(ModelAdmin):
    list_display = ["created_at", "reporter", "target_type", "reason", "status"]
    list_filter = ["status", "reason", "target_type"]
    raw_id_fields = ["reporter", "handled_by"]


@admin.register(Feedback)
class FeedbackAdmin(ModelAdmin):
    list_display = ["created_at", "user", "page", "message"]
    search_fields = ["message"]
    raw_id_fields = ["user"]
