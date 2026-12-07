from django.contrib import admin

from .models import Block, Connection, MessageReport

# Private messages themselves are deliberately not browsable in admin; moderators see only reported ones.


@admin.register(Connection)
class ConnectionAdmin(admin.ModelAdmin):
    list_display = ["requester", "addressee", "status", "created_at"]
    list_filter = ["status"]
    raw_id_fields = ["requester", "addressee"]


@admin.register(Block)
class BlockAdmin(admin.ModelAdmin):
    list_display = ["blocker", "blocked", "created_at"]
    raw_id_fields = ["blocker", "blocked"]


@admin.register(MessageReport)
class MessageReportAdmin(admin.ModelAdmin):
    list_display = ["reason", "status", "reporter", "created_at"]
    list_filter = ["status", "reason"]
    raw_id_fields = ["message", "reporter", "handled_by"]
