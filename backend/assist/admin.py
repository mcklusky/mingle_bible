from django.contrib import admin
from common.admin_base import ModelAdmin

from .models import AssistUse


@admin.register(AssistUse)
class AssistUseAdmin(ModelAdmin):
    list_display = ["created_at", "user", "mode", "input_tokens", "output_tokens"]
    list_filter = ["mode"]
    readonly_fields = list_display
