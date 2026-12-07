from django.contrib import admin

from .models import Buddy, BuddyVolunteer, Business, MentorProfile, Mentorship, Opportunity

admin.site.register(Opportunity, list_display=["title", "kind", "gathering_place", "closes_on"], list_filter=["kind"])
admin.site.register(Business, list_display=["name", "category", "owner", "status"], list_filter=["status"])
admin.site.register(MentorProfile, list_display=["user", "topics", "status", "available"], list_filter=["status"])
admin.site.register(Mentorship, list_display=["mentor", "mentee", "topic", "status"], list_filter=["status"])
admin.site.register(Buddy, list_display=["newcomer", "buddy", "assigned_by", "created_at"])
admin.site.register(BuddyVolunteer, list_display=["user", "created_at"])
