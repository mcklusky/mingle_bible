from django.contrib import admin

from .models import AssistUse


@admin.register(AssistUse)
class AssistUseAdmin(admin.ModelAdmin):
    list_display = ["created_at", "user", "mode", "input_tokens", "output_tokens"]
    list_filter = ["mode"]
    readonly_fields = list_display
