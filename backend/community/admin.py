from django.contrib import admin

from .models import Comment, Post


@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = ["created_at", "author", "feed_type", "status", "text"]
    list_filter = ["status", "feed_type"]
    raw_id_fields = ["author"]


@admin.register(Comment)
class CommentAdmin(admin.ModelAdmin):
    list_display = ["created_at", "author", "post", "status", "text"]
    list_filter = ["status"]
    raw_id_fields = ["author", "post"]
