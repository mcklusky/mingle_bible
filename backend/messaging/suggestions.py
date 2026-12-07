"""People you may know: people near you in the Church (your gathering place, ward or groups) you aren't connected
with yet, ranked by mutual connections. Only offered to people allowed to send connection requests."""

from collections import Counter

from django.db.models import Q
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import IsOnboarded
from community.models import GroupMembership

from . import rules
from .models import Connection, SuggestionDismissal
from .views import other_user, person

POOL, SHOWN = 400, 15


def friends_of(user_ids):
    """{user_id: set of accepted connections} for the given users."""
    out = {u: set() for u in user_ids}
    rows = Connection.objects.filter(Q(requester__in=user_ids) | Q(addressee__in=user_ids), status=Connection.Status.ACCEPTED)
    for a, b in rows.values_list("requester_id", "addressee_id"):
        if a in out:
            out[a].add(b)
        if b in out:
            out[b].add(a)
    return out


def suggestions(me):
    my_groups = GroupMembership.objects.filter(user=me).values("group_id")
    near = Q(home_gathering_place_id=me.home_gathering_place_id) if me.home_gathering_place_id else Q(pk__in=[])
    if me.ward_id:
        near |= Q(ward_id=me.ward_id)
    near |= Q(group_memberships__group_id__in=my_groups)
    linked = Connection.objects.filter(Q(requester=me) | Q(addressee=me)).values_list("requester_id", "addressee_id")
    skip = {me.pk} | rules.blocked_ids(me) | {u for pair in linked for u in pair}
    skip |= set(SuggestionDismissal.objects.filter(user=me).values_list("dismissed_id", flat=True))
    pool = list(User.objects.filter(near, status__in=rules.CAN_MESSAGE).exclude(membership_type="").exclude(display_name="", first_name="").exclude(pk__in=skip)
                .distinct().select_related("ward")[:POOL])
    if not pool:
        return []
    mine = friends_of([me.pk])[me.pk]
    theirs = friends_of([u.pk for u in pool])
    shared_groups = Counter(GroupMembership.objects.filter(group_id__in=my_groups, user__in=pool).values_list("user_id", flat=True))
    scored = []
    for u in pool:
        mutual = theirs[u.pk] & mine
        same_ward = bool(me.ward_id and u.ward_id == me.ward_id)
        score = len(mutual) * 10 + same_ward * 4 + shared_groups[u.pk] * 2 + bool(u.photo)
        scored.append((score, (u.display_name or u.first_name).lower(), u, mutual, same_ward))
    scored.sort(key=lambda s: (-s[0], s[1]))
    return scored[:SHOWN]


class PeopleYouMayKnow(APIView):
    """GET /api/people/suggestions/ → [{id, display_name, photo, mutual, mutual_people, reason}]"""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def get(self, request):
        me = request.user
        if not rules.can_start_requests(me):
            return Response([])
        rows = suggestions(me)
        faces = {u.pk: u for u in User.objects.filter(pk__in={m for *_, mutual, _ in rows for m in list(mutual)[:2]})}
        out = []
        for _, _, u, mutual, same_ward in rows:
            reason = (f"{len(mutual)} mutual {'connection' if len(mutual) == 1 else 'connections'}" if mutual
                      else f"{u.ward.name} ward" if same_ward else "Near you")
            out.append({**person(u, request), "display_name": u.display_name or u.first_name, "mutual": len(mutual), "reason": reason,
                        "mutual_people": [person(faces[m], request) for m in sorted(mutual)[:2]]})
        return Response(out)


class DismissSuggestion(APIView):
    """POST /api/people/suggestions/<user_id>/dismiss/: stop suggesting this person to me."""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def post(self, request, user_id):
        other = other_user(request.user, user_id)
        if other is None:
            return Response({"detail": "That's you."}, status=400)
        SuggestionDismissal.objects.get_or_create(user=request.user, dismissed=other)
        return Response(status=204)
