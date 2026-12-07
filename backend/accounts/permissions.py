"""Role + scope checks. Leader actions go through these, never through raw role names in views."""
from django.db.models import Q

from org.models import Ward

from .models import RoleAssignment, User

Role = RoleAssignment.Role
Scope = RoleAssignment.Scope

# Roles that may approve member accounts, and the scope each works at (permission matrix, 03-Roles).
APPROVER_ROLES = {
    Role.WARD_REP: Scope.WARD,
    Role.STAKE_LEADER: Scope.STAKE,
    Role.NATIONAL_ADMIN: Scope.COUNTRY,
}


def approvable_wards(user):
    """Wards whose pending members this user may approve."""
    if user.status != User.Status.ACTIVE:
        return Ward.objects.none()
    ids = {Scope.WARD: set(), Scope.STAKE: set(), Scope.COUNTRY: set()}
    for r in user.roles.filter(active=True, role__in=list(APPROVER_ROLES)):
        if r.scope_type == APPROVER_ROLES[r.role]:  # a mis-scoped assignment grants nothing
            ids[r.scope_type].add(r.scope_id)
    return Ward.objects.filter(
        Q(id__in=ids[Scope.WARD])
        | Q(stake_id__in=ids[Scope.STAKE])
        | Q(stake__region__country_id__in=ids[Scope.COUNTRY])
    )
