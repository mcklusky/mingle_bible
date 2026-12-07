"""Role + scope checks. Leader actions go through these, never through raw role names in views."""
from django.db.models import Q
from rest_framework.permissions import BasePermission

from org.models import Ward

from .models import RoleAssignment, User

Role = RoleAssignment.Role
Scope = RoleAssignment.Scope

# Each map: role -> the scope type it works at (permission matrix, 03-Roles).
APPROVER_ROLES = {
    Role.WARD_REP: Scope.WARD,
    Role.STAKE_LEADER: Scope.STAKE,
    Role.NATIONAL_ADMIN: Scope.COUNTRY,
}
EVENT_MANAGER_ROLES = {
    Role.WARD_REP: Scope.WARD,
    Role.GP_ADMIN: Scope.GATHERING_PLACE,
    Role.STAKE_LEADER: Scope.STAKE,
    Role.NATIONAL_ADMIN: Scope.COUNTRY,
}


def scope_ids(user, role_map):
    """{scope_type: {ids}} for the user's active roles in role_map. Inactive users hold no leader powers."""
    ids = {s: set() for s in Scope.values}
    if user.status != User.Status.ACTIVE:
        return ids
    for r in user.roles.filter(active=True, role__in=list(role_map)):
        if r.scope_type == role_map[r.role]:  # a mis-scoped assignment grants nothing
            ids[r.scope_type].add(r.scope_id)
    return ids


def wards_within(ids):
    return Ward.objects.filter(
        Q(id__in=ids[Scope.WARD])
        | Q(stake_id__in=ids[Scope.STAKE])
        | Q(stake__region__country_id__in=ids[Scope.COUNTRY])
    )


def approvable_wards(user):
    """Wards whose pending members this user may approve."""
    return wards_within(scope_ids(user, APPROVER_ROLES))


class IsOnboarded(BasePermission):
    message = "Finish signing up first."

    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.membership_type)
