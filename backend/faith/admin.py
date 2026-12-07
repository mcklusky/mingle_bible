from django.contrib import admin

from .models import ServiceHours


@admin.register(ServiceHours)
class ServiceHoursAdmin(admin.ModelAdmin):
    list_display = ["user", "date", "hours", "status", "gathering_place"]
    list_filter = ["status", "gathering_place"]
    raw_id_fields = ["user", "event", "reviewed_by"]
