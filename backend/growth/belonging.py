"""Newcomer buddies and the welcome pathway (PRD: newcomer buddy, friends pathway)."""
from datetime import timedelta

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import EVENT_MANAGER_ROLES, IsOnboarded, users_in_scope
from community.models import GroupMembership
from events.models import CheckIn, Event
from learning.models import Enrollment
from messaging.models import Connection
from messaging.rules import blocked_between, connection_between
from moderation.models import audit
from notifications.models import Notification
from notifications.service import notify

from .models import Buddy, BuddyVolunteer

PERMS = [IsAuthenticated, IsOnboarded]
NEW_FOR = timedelta(days=90)
CAN_WELCOME = (User.Status.ACTIVE, User.Status.LIMITED)


def pathway(user):
    """Welcome steps, worked out from what the person has actually done."""
    checkins = CheckIn.objects.filter(user=user)
    steps = [
        ("profile", "Add a photo or a few words about you", bool(user.photo or user.bio)),
        ("buddy", "Meet your welcome buddy", Buddy.objects.filter(newcomer=user).exists()),
        ("event", "Come to your first activity", checkins.exists()),
        ("group", "Join an interest group", GroupMembership.objects.filter(user=user).exists()),
        ("devotional", "Attend a devotional", checkins.filter(event__kind=Event.Kind.DEVOTIONAL).exists()),
        ("class", "Join a class", Enrollment.objects.filter(user=user, status__in=["enrolled", "completed"]).exists()),
    ]
    if user.membership_type == User.Membership.FRIEND:
        steps.append(("learn", "Tell us if you'd like to learn more about the gospel", user.wants_to_learn_more))
    return [{"key": k, "label": label, "done": done} for k, label, done in steps]


def connect(a, b):
    conn = connection_between(a, b)
    if conn is None:
        Connection.objects.create(requester=a, addressee=b, status=Connection.Status.ACCEPTED)
    elif conn.status != Connection.Status.ACCEPTED:
        conn.status = Connection.Status.ACCEPTED
        conn.save(update_fields=["status", "updated_at"])


class MyPathway(APIView):
    """GET /api/pathway/ my welcome steps and buddy · PUT {volunteer: bool} offer to be a buddy"""

    permission_classes = PERMS

    def get(self, request):
        u = request.user
        b = Buddy.objects.filter(newcomer=u).select_related("buddy").first()
        return Response({
            "steps": pathway(u),
            "buddy": {"id": b.buddy_id, "name": b.buddy.display_name} if b else None,
            "volunteer": BuddyVolunteer.objects.filter(user=u).exists(),
            "welcoming": [{"id": x.newcomer_id, "name": x.newcomer.display_name} for x in Buddy.objects.filter(buddy=u).select_related("newcomer")],
        })

    def put(self, request):
        u = request.user
        if request.data.get("volunteer"):
            if u.status != User.Status.ACTIVE:
                return Response({"detail": "Approved members can volunteer as buddies."}, status=400)
            BuddyVolunteer.objects.get_or_create(user=u)
        else:
            BuddyVolunteer.objects.filter(user=u).delete()
        return self.get(request)


class Newcomers(APIView):
    """GET /api/newcomers/ people who joined in the last 90 days in places I manage, plus volunteers ·
    POST /api/newcomers/<user_id>/ {buddy: user_id} pair them (connects the two for messaging)"""

    permission_classes = PERMS

    def people(self, user):
        return users_in_scope(user, EVENT_MANAGER_ROLES).filter(status__in=CAN_WELCOME)

    def get(self, request):
        people = self.people(request.user)
        new = people.filter(created_at__gte=timezone.now() - NEW_FOR).select_related("buddy__buddy").order_by("-created_at")
        rows = []
        for u in new[:200]:
            steps = pathway(u)
            b = getattr(u, "buddy", None)
            rows.append({
                "id": u.id, "name": u.display_name, "membership_type": u.membership_type, "joined": u.created_at.date(),
                "wants_to_learn_more": u.wants_to_learn_more, "buddy": b.buddy.display_name if b else None,
                "steps_done": sum(s["done"] for s in steps), "steps_total": len(steps),
            })
        vols = people.filter(buddy_volunteer__isnull=False, status=User.Status.ACTIVE)
        return Response({"newcomers": rows, "volunteers": [{"id": v.id, "name": v.display_name} for v in vols]})

    def post(self, request, pk):
        people = self.people(request.user)
        newcomer = get_object_or_404(people, pk=pk)
        buddy = get_object_or_404(people.filter(buddy_volunteer__isnull=False, status=User.Status.ACTIVE), pk=request.data.get("buddy"))
        if buddy.pk == newcomer.pk or blocked_between(buddy, newcomer):
            return Response({"detail": "Pick someone else as buddy."}, status=400)
        with transaction.atomic():
            Buddy.objects.update_or_create(newcomer=newcomer, defaults={"buddy": buddy, "assigned_by": request.user})
            connect(buddy, newcomer)
        audit(request, "buddy_assigned", newcomer, buddy=str(buddy.pk))
        notify([newcomer], Notification.Type.CONNECTION, f"Meet {buddy.display_name}, your welcome buddy",
               "They'll help you find your feet. Say hello!", f"/messages/{buddy.pk}")
        notify([buddy], Notification.Type.CONNECTION, f"You're welcoming {newcomer.display_name}",
               "Send a hello and invite them to the next activity.", f"/messages/{newcomer.pk}")
        return Response(status=204)
