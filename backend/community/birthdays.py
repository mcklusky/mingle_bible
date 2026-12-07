"""Birthday shout-outs. Members opt in (User.celebrate_birthday); on the day, their gathering place sees them on the
home page and can send one "happy birthday" each a year. Only the day is ever shown, never the year or age."""

import calendar

from django.db.models import Q
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import IsOnboarded
from messaging.rules import blocked_ids
from notifications.models import Notification
from notifications.service import notify

from .models import BirthdayWish

CAN_CELEBRATE = (User.Status.ACTIVE, User.Status.LIMITED)


def born_today(today):
    q = Q(date_of_birth__month=today.month, date_of_birth__day=today.day)
    if today.month == 2 and today.day == 28 and not calendar.isleap(today.year):
        q |= Q(date_of_birth__month=2, date_of_birth__day=29)  # leap-day birthdays move to 28 Feb
    return q


def celebrants(viewer, today):
    if not viewer.home_gathering_place_id:
        return User.objects.none()
    return (User.objects.filter(born_today(today), home_gathering_place_id=viewer.home_gathering_place_id,
                                celebrate_birthday=True, status__in=CAN_CELEBRATE)
            .exclude(pk=viewer.pk).exclude(pk__in=blocked_ids(viewer)).order_by("first_name"))


class Birthdays(APIView):
    """GET /api/birthdays/ → {mine: null | {wishes: [names]}, today: [{id, name, photo, wished}]}"""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def get(self, request):
        me, today = request.user, timezone.localdate()
        mine = None
        if me.date_of_birth and User.objects.filter(born_today(today), pk=me.pk).exists():
            senders = (BirthdayWish.objects.filter(recipient=me, year=today.year).exclude(sender_id__in=blocked_ids(me))
                       .select_related("sender").order_by("created_at"))
            mine = {"wishes": [w.sender.display_name or w.sender.first_name for w in senders]}
        people = list(celebrants(me, today))
        wished = set(BirthdayWish.objects.filter(sender=me, year=today.year, recipient__in=people).values_list("recipient_id", flat=True))
        return Response({"mine": mine, "today": [{
            "id": u.id, "name": u.display_name or u.first_name, "photo": request.build_absolute_uri(u.photo.url) if u.photo else None,
            "wished": u.id in wished,
        } for u in people]})


class WishBirthday(APIView):
    """POST /api/birthdays/<user_id>/wish/: once a year, only to someone celebrating today at my gathering place."""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def post(self, request, user_id):
        me, today = request.user, timezone.localdate()
        if me.status not in CAN_CELEBRATE:
            return Response({"detail": "Your account can't send wishes right now."}, status=403)
        person = celebrants(me, today).filter(pk=user_id).first()
        if person is None:
            return Response({"detail": "It isn't their birthday today."}, status=404)
        _, created = BirthdayWish.objects.get_or_create(sender=me, recipient=person, year=today.year)
        if not created:
            return Response({"wished": True})  # already sent; sending twice changes nothing
        name = me.display_name or me.first_name or "Someone"
        notify([person], Notification.Type.BIRTHDAY, f"{name} wished you a happy birthday 🎉", link="/")
        return Response({"wished": True}, status=201)
