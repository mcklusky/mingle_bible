from django.contrib import admin
from common.admin_base import ModelAdmin
from unfold.admin import TabularInline

from .models import Country, GatheringPlace, Region, Stake, Ward

admin.site.register(Country, ModelAdmin)
admin.site.register(Region, ModelAdmin, list_display=["name", "country"])


class WardInline(TabularInline):
    """Type a stake's wards and branches straight onto the stake's page."""

    model = Ward
    fields = ["name", "type", "is_active"]
    extra = 3


@admin.register(Stake)
class StakeAdmin(ModelAdmin):
    list_display = ["name", "type", "region", "ward_count", "is_active"]
    list_filter = ["region", "type"]
    search_fields = ["name"]
    inlines = [WardInline]

    @admin.display(description="Wards and branches")
    def ward_count(self, stake):
        return stake.wards.filter(is_active=True).count()


admin.site.register(Ward, ModelAdmin, list_display=["name", "type", "stake", "is_active"], list_filter=["stake"])
admin.site.register(GatheringPlace, ModelAdmin, list_display=["name", "is_active"], filter_horizontal=["stakes"])
