from django.contrib import admin
from common.admin_base import ModelAdmin

from .models import FamilyHistoryLog, ServiceHours


@admin.register(ServiceHours)
class ServiceHoursAdmin(ModelAdmin):
    list_display = ["user", "date", "hours", "status", "gathering_place"]
    list_filter = ["status", "gathering_place"]
    raw_id_fields = ["user", "event", "reviewed_by"]


# Ancestor trees are private to each member and left out of the admin on purpose.
@admin.register(FamilyHistoryLog)
class FamilyHistoryLogAdmin(ModelAdmin):
    list_display = ["user", "date", "kind", "count", "gathering_place"]
    list_filter = ["kind", "gathering_place"]
    raw_id_fields = ["user"]
