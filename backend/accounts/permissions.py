"""Role + scope checks. Leader actions go through these, never through raw role names in views."""
from django.db.models import Q
from rest_framework.permissions import BasePermission

from org.models import Country, GatheringPlace, Region, Stake, Ward

from .models import RoleAssignment, User

Role = RoleAssignment.Role
Scope = RoleAssignment.Scope

# Each map: role -> the scope type it works at (permission matrix, 03-Roles).
APPROVER_ROLES = {
    Role.WARD_REP: Scope.WARD,
    Role.STAKE_LEADER: Scope.STAKE,
    Role.REGIONAL_LEADER: Scope.REGION,
    Role.NATIONAL_ADMIN: Scope.COUNTRY,
}
# Hide content / handle reports. Moderators may be scoped to a gathering place or a stake.
MODERATOR_ROLES = {
    Role.GP_ADMIN: Scope.GATHERING_PLACE,
    Role.STAKE_LEADER: Scope.STAKE,
    Role.MODERATOR: (Scope.GATHERING_PLACE, Scope.STAKE),
    Role.REGIONAL_LEADER: Scope.REGION,
    Role.NATIONAL_ADMIN: Scope.COUNTRY,
}
# Suspend users (03-Roles): not gathering place admins.
SUSPENDER_ROLES = {
    Role.STAKE_LEADER: Scope.STAKE,
    Role.MODERATOR: (Scope.GATHERING_PLACE, Scope.STAKE),
    Role.REGIONAL_LEADER: Scope.REGION,
    Role.NATIONAL_ADMIN: Scope.COUNTRY,
}
EVENT_MANAGER_ROLES = {
    Role.WARD_REP: Scope.WARD,
    Role.GP_ADMIN: Scope.GATHERING_PLACE,
    Role.STAKE_LEADER: Scope.STAKE,
    Role.REGIONAL_LEADER: Scope.REGION,
    Role.NATIONAL_ADMIN: Scope.COUNTRY,
}


def scope_ids(user, role_map):
    """{scope_type: {ids}} for the user's active roles in role_map. Inactive users hold no leader powers."""
    ids = {s: set() for s in Scope.values}
    if user.status != User.Status.ACTIVE:
        return ids
    for r in user.roles.filter(active=True, role__in=list(role_map)):
        allowed = role_map[r.role]
        if r.scope_type in (allowed if isinstance(allowed, tuple) else (allowed,)):  # mis-scoped grants nothing
            ids[r.scope_type].add(r.scope_id)
    return ids


def wards_within(ids):
    return Ward.objects.filter(
        Q(id__in=ids[Scope.WARD])
        | Q(stake_id__in=ids[Scope.STAKE])
        | Q(stake__region_id__in=ids[Scope.REGION])
        | Q(stake__region__country_id__in=ids[Scope.COUNTRY])
    )


def scoped_places(user, role_map):
    """{"ward"|"stake"|"gathering_place"|"national": queryset} of org objects the user's roles cover.
    Stake roles cover the stake's wards and the gathering places serving it; region roles cover the region's stakes;
    country roles cover everything."""
    ids = scope_ids(user, role_map)
    countries, regions = ids[Scope.COUNTRY], ids[Scope.REGION]
    return {
        "region": Region.objects.filter(Q(id__in=regions) | Q(country_id__in=countries)),
        "ward": wards_within(ids),
        "stake": Stake.objects.filter(Q(id__in=ids[Scope.STAKE]) | Q(region_id__in=regions) | Q(region__country_id__in=countries)),
        "gathering_place": GatheringPlace.objects.filter(
            Q(id__in=ids[Scope.GATHERING_PLACE])
            | Q(stakes__in=ids[Scope.STAKE])  # places serving a stake are within that stake's scope
            | Q(stakes__region_id__in=regions)
            | Q(stakes__region__country_id__in=countries)
        ).distinct(),
        "national": Country.objects.filter(id__in=countries),
    }


def users_in_scope(user, role_map):
    """Ordinary users (no active leader role) whose ward or home gathering place the user's roles cover."""
    places = scoped_places(user, role_map)
    leaders = RoleAssignment.objects.filter(active=True).values("user_id")
    return (
        User.objects.filter(Q(ward__in=places["ward"]) | Q(home_gathering_place__in=places["gathering_place"]))
        .exclude(pk=user.pk).exclude(pk__in=leaders).distinct()
    )


def approvable_wards(user):
    """Wards whose pending members this user may approve."""
    return wards_within(scope_ids(user, APPROVER_ROLES))


class IsOnboarded(BasePermission):
    message = "Finish signing up first."

    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.membership_type)
