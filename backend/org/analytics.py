"""GET /api/analytics/ — aggregate numbers for leaders over the places their roles cover (R4 national analytics).
Counts only; no names leave this endpoint."""
from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import EVENT_MANAGER_ROLES, IsOnboarded, scoped_places
from events.models import CheckIn, Event
from events.rules import manage_q
from faith.models import ServiceHours
from learning.models import Enrollment

S = User.Status


def months_back(n, now):
    first = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    out = [first]
    for _ in range(n - 1):
        out.append((out[-1] - timedelta(days=1)).replace(day=1))
    return list(reversed(out))


def by_month(qs, field, start, months):
    counts = {r["m"].strftime("%Y-%m"): r["n"] for r in qs.filter(**{f"{field}__gte": start})
              .annotate(m=TruncMonth(field)).values("m").annotate(n=Count("id")).order_by()}
    return [{"month": m.strftime("%Y-%m"), "count": counts.get(m.strftime("%Y-%m"), 0)} for m in months]


class Analytics(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def get(self, request):
        user = request.user
        places = scoped_places(user, EVENT_MANAGER_ROLES)
        if not any(qs.exists() for qs in places.values()):
            return Response({"detail": "Analytics are for leaders."}, status=403)
        now = timezone.now()
        months = months_back(12, now)
        since90 = now - timedelta(days=90)

        people = User.objects.filter(Q(ward__in=places["ward"]) | Q(home_gathering_place__in=places["gathering_place"])).distinct()
        events = Event.objects.filter(manage_q(user))
        checkins = CheckIn.objects.filter(event__in=events)
        active = people.filter(status__in=[S.ACTIVE, S.LIMITED])
        recent = active.filter(check_ins__checked_in_at__gte=since90).distinct().count()
        total = active.count()
        hours = ServiceHours.objects.filter(gathering_place__in=places["gathering_place"], status="approved").aggregate(t=Sum("hours"))["t"] or Decimal("0")

        def breakdown(level, objs, ward_path):
            rows = []
            for o in objs.order_by("name")[:60]:
                ppl = User.objects.filter(**{ward_path: o}, status__in=[S.ACTIVE, S.LIMITED])
                rows.append({
                    "name": o.name,
                    "members": ppl.filter(membership_type="member").count(),
                    "friends": ppl.filter(membership_type="friend").count(),
                    "active_90": ppl.filter(check_ins__checked_in_at__gte=since90).distinct().count(),
                })
            return {"level": level, "rows": rows}

        regions = places["region"]
        split = breakdown("region", regions, "ward__stake__region") if regions.count() > 1 else breakdown("stake", places["stake"], "ward__stake")

        return Response({
            "people": {
                "members": active.filter(membership_type="member").count(),
                "friends": active.filter(membership_type="friend").count(),
                "pending": people.filter(status=S.PENDING).count(),
                "active_90": recent,
                "active_90_pct": round(100 * recent / total) if total else 0,
            },
            "events_held_12m": events.filter(status__in=["published", "completed"], ends_at__lt=now, ends_at__gte=months[0]).count(),
            "events_by_kind_12m": list(events.filter(ends_at__gte=months[0], ends_at__lt=now).exclude(status="cancelled")
                                       .values("kind").annotate(count=Count("id")).order_by("-count")),
            "service_hours": f"{hours:.1f}",
            "classes_completed": Enrollment.objects.filter(course__gathering_place__in=places["gathering_place"], status="completed").count(),
            "signups_by_month": by_month(people, "created_at", months[0], months),
            "checkins_by_month": by_month(checkins, "checked_in_at", months[0], months),
            "breakdown": split,
        })
