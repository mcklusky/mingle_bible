from django.contrib import admin

from common.admin_base import ModelAdmin

from .models import Book


@admin.register(Book)
class BookAdmin(ModelAdmin):
    list_display = ["name", "volume_title", "chapters"]
    list_filter = ["volume_title"]
    search_fields = ["name"]

    def has_add_permission(self, request):
        return False  # loaded by `manage.py load_scriptures`

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
