from django.contrib import admin

from .models import Country, GatheringPlace, Region, Stake, Ward

admin.site.register(Country)
admin.site.register(Region, list_display=["name", "country"])


class WardInline(admin.TabularInline):
    """Type a stake's wards and branches straight onto the stake's page."""

    model = Ward
    fields = ["name", "type", "is_active"]
    extra = 3


@admin.register(Stake)
class StakeAdmin(admin.ModelAdmin):
    list_display = ["name", "type", "region", "ward_count", "is_active"]
    list_filter = ["region", "type"]
    search_fields = ["name"]
    inlines = [WardInline]

    @admin.display(description="Wards and branches")
    def ward_count(self, stake):
        return stake.wards.filter(is_active=True).count()


admin.site.register(Ward, list_display=["name", "type", "stake", "is_active"], list_filter=["stake"])
admin.site.register(GatheringPlace, list_display=["name", "is_active"], filter_horizontal=["stakes"])
