from django.contrib import admin

from .models import Interest, MemberApproval, RoleAssignment, User


class RoleInline(admin.TabularInline):
    model = RoleAssignment
    fk_name = "user"
    extra = 0
    exclude = ["assigned_by"]


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ["phone", "display_name", "membership_type", "status", "ward", "home_gathering_place"]
    list_filter = ["status", "membership_type", "home_gathering_place"]
    search_fields = ["phone", "first_name", "last_name", "display_name"]
    exclude = ["password", "user_permissions", "groups"]
    readonly_fields = ["last_login", "last_seen_at", "terms_accepted_at"]
    filter_horizontal = ["interests"]
    inlines = [RoleInline]


@admin.register(RoleAssignment)
class RoleAssignmentAdmin(admin.ModelAdmin):
    list_display = ["user", "role", "scope_type", "scope_id", "active"]
    list_filter = ["role", "scope_type", "active"]

    def save_model(self, request, obj, form, change):
        if not change:
            obj.assigned_by = request.user
        super().save_model(request, obj, form, change)


admin.site.register(Interest)
admin.site.register(MemberApproval)
