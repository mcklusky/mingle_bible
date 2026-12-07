from decimal import Decimal

from django.db.models import Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import EVENT_MANAGER_ROLES, IsOnboarded, scoped_places
from events.models import CheckIn, Event
from learning.models import Enrollment
from moderation.models import audit

from .models import ServiceHours

PERMS = [IsAuthenticated, IsOnboarded]
H = ServiceHours.Status


class HoursSerializer(serializers.ModelSerializer):
    event_title = serializers.CharField(source="event.title", read_only=True, default=None)
    name = serializers.CharField(source="user.display_name", read_only=True)

    class Meta:
        model = ServiceHours
        fields = ["id", "event", "event_title", "date", "hours", "description", "status", "name", "created_at"]
        read_only_fields = ["status"]

    def validate_date(self, d):
        if d > timezone.localdate():
            raise serializers.ValidationError("Log hours after you've served.")
        return d


class MyHours(APIView):
    """GET /api/service-hours/ mine with totals · POST {date, hours, description, event?}"""

    permission_classes = PERMS

    def get(self, request):
        qs = ServiceHours.objects.filter(user=request.user).select_related("event", "user")
        approved = qs.filter(status=H.APPROVED).aggregate(t=Sum("hours"))["t"] or Decimal("0")
        return Response({"approved_total": f"{approved:.1f}", "entries": HoursSerializer(qs, many=True).data})

    def post(self, request):
        user = request.user
        if user.status not in (User.Status.ACTIVE, User.Status.LIMITED):
            return Response({"detail": "Your account can't log service right now."}, status=400)
        s = HoursSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        event = s.validated_data.get("event")
        if event and event.kind != Event.Kind.SERVICE:
            return Response({"event": ["Pick a service project, or leave it empty."]}, status=400)
        attended = bool(event) and CheckIn.objects.filter(event=event, user=user).exists()
        place = event.gathering_place if event else user.home_gathering_place
        if place is None:
            return Response({"detail": "Choose your gathering place in your profile first."}, status=400)
        entry = s.save(user=user, gathering_place=place, status=H.APPROVED if attended else H.PENDING)
        return Response(HoursSerializer(entry).data, status=status.HTTP_201_CREATED)


class HoursReview(APIView):
    """GET /api/service-hours/review/ pending hours I can approve · POST /api/service-hours/<id>/ {approve: bool}"""

    permission_classes = PERMS

    def scope(self, user):
        return ServiceHours.objects.filter(gathering_place__in=scoped_places(user, EVENT_MANAGER_ROLES)["gathering_place"]).exclude(user=user)

    def get(self, request):
        qs = self.scope(request.user).filter(status=H.PENDING).select_related("event", "user")
        return Response(HoursSerializer(qs, many=True).data)

    def post(self, request, pk):
        entry = get_object_or_404(self.scope(request.user).filter(status=H.PENDING), pk=pk)
        entry.status = H.APPROVED if request.data.get("approve") else H.REJECTED
        entry.reviewed_by = request.user
        entry.save(update_fields=["status", "reviewed_by", "updated_at"])
        audit(request, f"service_hours_{entry.status}", entry, hours=str(entry.hours))
        return Response(HoursSerializer(entry).data)


STAMP_KINDS = {Event.Kind.ACTIVITY: "event", Event.Kind.DEVOTIONAL: "devotional", Event.Kind.SERVICE: "service", Event.Kind.TEMPLE_TRIP: "temple"}


class Passport(APIView):
    """GET /api/passport/ — YSA Passport (PRD G): stamps for events, classes, service and temple trips,
    across gathering places. Worked out from attendance on each request, so it can never drift."""

    permission_classes = PERMS

    def get(self, request):
        user = request.user
        checkins = CheckIn.objects.filter(user=user).select_related("event__gathering_place").order_by("-checked_in_at")
        stamps = [{
            "kind": STAMP_KINDS.get(c.event.kind, "event"), "title": c.event.title, "place": c.event.gathering_place.name,
            "date": timezone.localtime(c.checked_in_at).date(),
        } for c in checkins]
        classes = Enrollment.objects.filter(user=user, status=Enrollment.Status.COMPLETED).select_related("course__gathering_place")
        stamps += [{"kind": "class", "title": e.course.title, "place": e.course.gathering_place.name,
                    "date": timezone.localtime(e.completed_at).date() if e.completed_at else None} for e in classes]
        stamps.sort(key=lambda s: s["date"] or timezone.localdate(), reverse=True)
        hours = ServiceHours.objects.filter(user=user, status=H.APPROVED).aggregate(t=Sum("hours"))["t"] or Decimal("0")
        counts = {k: sum(1 for s in stamps if s["kind"] == k) for k in ("event", "devotional", "service", "temple", "class")}
        return Response({
            "name": user.display_name, "since": user.created_at.date(), "stamps": stamps, "counts": counts,
            "service_hours": f"{hours:.1f}", "places_visited": len({s["place"] for s in stamps}),
        })
