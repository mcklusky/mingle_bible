from django.contrib import admin
from common.admin_base import ModelAdmin
from unfold.admin import TabularInline

from .models import Comment, Group, GroupMembership, Post


@admin.register(Post)
class PostAdmin(ModelAdmin):
    list_display = ["created_at", "author", "feed_type", "status", "text"]
    list_filter = ["status", "feed_type"]
    raw_id_fields = ["author"]


@admin.register(Comment)
class CommentAdmin(ModelAdmin):
    list_display = ["created_at", "author", "post", "status", "text"]
    list_filter = ["status"]
    raw_id_fields = ["author", "post"]


class MembershipInline(TabularInline):
    model = GroupMembership
    extra = 0
    raw_id_fields = ["user"]


@admin.register(Group)
class GroupAdmin(ModelAdmin):
    list_display = ["name", "gathering_place", "is_active"]
    list_filter = ["gathering_place", "is_active"]
    inlines = [MembershipInline]
