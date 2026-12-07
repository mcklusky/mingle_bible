from django.contrib import admin

from .models import Country, GatheringPlace, Region, Stake, Ward

admin.site.register(Country)
admin.site.register(Region, list_display=["name", "country"])
admin.site.register(Stake, list_display=["name", "type", "region", "is_active"], list_filter=["region"])
admin.site.register(Ward, list_display=["name", "type", "stake", "is_active"], list_filter=["stake"])
admin.site.register(GatheringPlace, list_display=["name", "is_active"], filter_horizontal=["stakes"])
