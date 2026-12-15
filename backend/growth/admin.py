from django.contrib import admin
from common.admin_base import ModelAdmin

from .models import Buddy, BuddyVolunteer, Business, MentorProfile, Mentorship, Opportunity

admin.site.register(Opportunity, ModelAdmin, list_display=["title", "kind", "gathering_place", "closes_on"], list_filter=["kind"])
admin.site.register(Business, ModelAdmin, list_display=["name", "category", "owner", "status"], list_filter=["status"])
admin.site.register(MentorProfile, ModelAdmin, list_display=["user", "topics", "status", "available"], list_filter=["status"])
admin.site.register(Mentorship, ModelAdmin, list_display=["mentor", "mentee", "topic", "status"], list_filter=["status"])
admin.site.register(Buddy, ModelAdmin, list_display=["newcomer", "buddy", "assigned_by", "created_at"])
admin.site.register(BuddyVolunteer, ModelAdmin, list_display=["user", "created_at"])
