from django.contrib import admin

from .models import Event, Registration


class RegistrationInline(admin.TabularInline):
    model = Registration
    fk_name = "event"
    extra = 0
    raw_id_fields = ["user", "approved_by"]


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ["title", "starts_at", "gathering_place", "audience_scope", "status"]
    list_filter = ["status", "audience_scope", "gathering_place"]
    search_fields = ["title"]
    raw_id_fields = ["created_by"]
    inlines = [RegistrationInline]
