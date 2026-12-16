from django.contrib import admin
from django.contrib.auth.admin import GroupAdmin as BaseGroupAdmin
from django.contrib.auth.models import Group
from common.admin_base import ModelAdmin
from unfold.admin import TabularInline
from unfold.widgets import UnfoldAdminEmailInputWidget, UnfoldAdminSelect2Widget
from django import forms
from django.core.exceptions import ValidationError

from moderation.models import audit

from .models import Interest, MemberApproval, MemberConversion, NameChange, RoleAssignment, User, WardChange


def _mask_email(value):
    if not value:
        return ""
    local, _, domain = value.partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"


class UserAdminForm(forms.ModelForm):
    email = forms.EmailField(
        required=False,
        widget=UnfoldAdminEmailInputWidget,
        help_text="For a member who has lost access to their old inbox, set the verified replacement address here. This is recorded in the audit log.",
    )

    class Meta:
        model = User
        fields = "__all__"

    def clean_email(self):
        email = (self.cleaned_data.get("email") or "").strip()
        if email and User.objects.filter(email__iexact=email).exclude(pk=self.instance.pk).exists():
            raise ValidationError("This email is already used by another account.")
        return email or None


def scope_choices():
    """Every place a role can apply to, grouped, as "type:uuid" values (searchable in the admin)."""
    from community.models import Group as InterestGroup
    from org.models import Country, GatheringPlace, Region, Stake, Ward

    S = RoleAssignment.Scope
    sources = [
        ("Gathering places", S.GATHERING_PLACE, GatheringPlace.objects.order_by("name")),
        ("Wards and branches", S.WARD, Ward.objects.select_related("stake").order_by("name")),
        ("Stakes", S.STAKE, Stake.objects.order_by("name")),
        ("Interest groups", S.GROUP, InterestGroup.objects.order_by("name")),
        ("Regions", S.REGION, Region.objects.order_by("name")),
        ("Countries", S.COUNTRY, Country.objects.order_by("name")),
    ]
    return [("", "Choose where this role applies…")] + [
        (label, [(f"{scope}:{obj.pk}", str(obj)) for obj in qs]) for label, scope, qs in sources
    ]


class RoleAssignmentForm(forms.ModelForm):
    """Pick the place from a list instead of typing its ID (scope_type + scope_id are set from it)."""

    place = forms.ChoiceField(label="Where", widget=UnfoldAdminSelect2Widget,
                              help_text="The ward, stake, gathering place or group this role covers.")

    class Meta:
        model = RoleAssignment
        exclude = ["scope_type", "scope_id", "assigned_by"]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["place"].choices = scope_choices()
        if self.instance.pk:
            self.initial["place"] = f"{self.instance.scope_type}:{self.instance.scope_id}"

    def clean_place(self):
        value = self.cleaned_data["place"]
        scope, _, pk = value.partition(":")
        if scope not in RoleAssignment.Scope.values or not pk:
            raise ValidationError("Choose a place from the list.")
        return value

    def save(self, commit=True):
        scope, _, pk = self.cleaned_data["place"].partition(":")
        self.instance.scope_type, self.instance.scope_id = scope, pk
        return super().save(commit)


class RoleInline(TabularInline):
    model = RoleAssignment
    form = RoleAssignmentForm
    fk_name = "user"
    extra = 0


@admin.register(User)
class UserAdmin(ModelAdmin):
    form = UserAdminForm
    list_display = ["phone", "display_name", "email", "membership_type", "status", "ward", "home_gathering_place"]
    list_filter = ["status", "membership_type", "calling", "home_gathering_place"]
    search_fields = ["phone", "email", "first_name", "last_name", "display_name"]
    exclude = ["password", "user_permissions", "groups"]
    readonly_fields = ["last_login", "last_seen_at", "terms_accepted_at", "guidelines_accepted_at"]
    filter_horizontal = ["interests"]
    inlines = [RoleInline]

    def save_model(self, request, obj, form, change):
        old_email = User.objects.filter(pk=obj.pk).values_list("email", flat=True).first() if change else None
        super().save_model(request, obj, form, change)
        audit(request, "user_admin_changed" if change else "user_admin_added", obj, fields=form.changed_data)
        if change and old_email != obj.email:
            audit(
                request, "user_email_admin_recovered", obj,
                old=_mask_email(old_email), new=_mask_email(obj.email),
            )

    def save_formset(self, request, form, formset, change):
        super().save_formset(request, form, formset, change)
        if formset.model is not RoleAssignment:
            return
        for assignment in formset.new_objects:
            assignment.assigned_by = request.user
            assignment.save(update_fields=["assigned_by", "updated_at"])
            audit(
                request, "role_assignment_added", assignment,
                user=str(assignment.user_id), role=assignment.role,
                scope_type=assignment.scope_type, scope_id=str(assignment.scope_id),
            )
        for assignment, fields in formset.changed_objects:
            audit(
                request, "role_assignment_changed", assignment,
                user=str(assignment.user_id), fields=fields,
            )
        for assignment in formset.deleted_objects:
            audit(
                request, "role_assignment_deleted", assignment,
                user=str(assignment.user_id), role=assignment.role,
                scope_type=assignment.scope_type, scope_id=str(assignment.scope_id),
            )

    def has_delete_permission(self, request, obj=None):
        # Account deletion must use the anonymization workflow so attendance and reports survive.
        return False


@admin.register(RoleAssignment)
class RoleAssignmentAdmin(ModelAdmin):
    form = RoleAssignmentForm
    list_display = ["user", "role", "scope_type", "where", "active"]
    autocomplete_fields = ["user"]

    @admin.display(description="Where")
    def where(self, obj):
        from community.models import Group as InterestGroup
        from org.models import Country, GatheringPlace, Region, Stake, Ward

        S = RoleAssignment.Scope
        model = {S.GATHERING_PLACE: GatheringPlace, S.WARD: Ward, S.STAKE: Stake, S.GROUP: InterestGroup,
                 S.REGION: Region, S.COUNTRY: Country}.get(obj.scope_type)
        place = model.objects.filter(pk=obj.scope_id).first() if model else None
        return str(place) if place else obj.scope_id
    list_filter = ["role", "scope_type", "active"]

    def save_model(self, request, obj, form, change):
        old_scope = None
        if change:
            old = RoleAssignment.objects.filter(pk=obj.pk).values("role", "scope_type", "scope_id").first()
            if old:
                old_scope = {key: str(value) for key, value in old.items()}
        if not change:
            obj.assigned_by = request.user
        super().save_model(request, obj, form, change)
        audit(
            request, "role_assignment_changed" if change else "role_assignment_added", obj,
            user=str(obj.user_id), old=old_scope,
            role=obj.role, scope_type=obj.scope_type, scope_id=str(obj.scope_id),
        )

    def delete_model(self, request, obj):
        audit(
            request, "role_assignment_deleted", obj,
            user=str(obj.user_id), role=obj.role,
            scope_type=obj.scope_type, scope_id=str(obj.scope_id),
        )
        super().delete_model(request, obj)

    def delete_queryset(self, request, queryset):
        for obj in queryset:
            audit(
                request, "role_assignment_deleted", obj,
                user=str(obj.user_id), role=obj.role,
                scope_type=obj.scope_type, scope_id=str(obj.scope_id),
            )
        super().delete_queryset(request, queryset)


admin.site.register(Interest, ModelAdmin)


@admin.register(MemberApproval)
class MemberApprovalAdmin(ModelAdmin):
    list_display = ["user", "decision", "reviewer", "decided_at"]
    list_filter = ["decision", "decided_at"]
    search_fields = ["user__phone", "user__display_name", "user__first_name", "user__last_name"]
    raw_id_fields = ["user", "reviewer"]


class RequestRecordAdmin(ModelAdmin):
    list_filter = ["status", "created_at"]
    readonly_fields = ["user", "target_ward", "target_gathering_place", "status", "reviewer", "reason", "decided_at", "created_at", "updated_at"]
    raw_id_fields = ["user", "reviewer"]
    date_hierarchy = "created_at"

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(WardChange)
class WardChangeAdmin(RequestRecordAdmin):
    list_display = ["user", "target_ward", "target_gathering_place", "status", "created_at"]
    search_fields = ["user__phone", "user__display_name", "target_ward__name"]


@admin.register(NameChange)
class NameChangeAdmin(RequestRecordAdmin):
    list_display = ["user", "first_name", "last_name", "status", "created_at"]
    search_fields = ["user__phone", "user__display_name", "first_name", "last_name"]
    readonly_fields = ["user", "first_name", "last_name", "note", "reviewer", "decided_at", "created_at"]


@admin.register(MemberConversion)
class MemberConversionAdmin(RequestRecordAdmin):
    list_display = ["user", "target_ward", "target_gathering_place", "status", "created_at"]
    search_fields = ["user__phone", "user__display_name", "target_ward__name"]


# Django's permission groups, restyled to match the rest of the admin.
admin.site.unregister(Group)


@admin.register(Group)
class GroupAdmin(BaseGroupAdmin, ModelAdmin):
    pass
