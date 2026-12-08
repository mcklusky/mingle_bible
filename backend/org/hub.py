"""Cross-app endpoints for the app chrome: global search, unread badges and the leader dashboard."""
from datetime import timedelta

from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import MemberConversion, User, WardChange
from accounts.permissions import EVENT_MANAGER_ROLES, IsOnboarded, approvable_wards, scoped_places
from accounts.views import name_changes_for, pending_members_for
from community.models import ContentStatus, Group
from community.rules import visible_posts
from events import rules as event_rules
from events.models import CheckIn, Event, Payment, Registration
from faith.models import ServiceHours
from growth.models import Business, MentorProfile, Review
from learning.rules import visible_courses
from messaging import rules as msg_rules
from messaging.models import Connection, Message
from messaging.views import moderated_message_reports, person
from moderation.models import Report
from moderation.views import moderated_targets
from notifications.models import Notification

PERMS = [IsAuthenticated, IsOnboarded]
R = Registration.Status


class Search(APIView):
    """GET /api/search/?q= people, events, groups, classes and posts the caller may see (5 of each)."""

    permission_classes = PERMS

    def get(self, request):
        q = request.query_params.get("q", "").strip()[:60]
        if len(q) < 2:
            return Response({"people": [], "events": [], "groups": [], "classes": [], "posts": []})
        u = request.user
        people = (User.objects.filter(status__in=msg_rules.CAN_MESSAGE).exclude(pk=u.pk).exclude(pk__in=msg_rules.blocked_ids(u))
                  .filter(Q(display_name__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q)).order_by("display_name")[:5])
        events = (Event.objects.filter(event_rules.visible_q(u), ends_at__gte=timezone.now())
                  .filter(Q(title__icontains=q) | Q(venue_name__icontains=q)).order_by("starts_at")[:5])
        groups = Group.objects.filter(is_active=True, name__icontains=q).select_related("gathering_place").order_by("name")[:5]
        classes = visible_courses(u).filter(title__icontains=q).order_by("title")[:5]
        posts = (visible_posts(u).filter(Q(text__icontains=q) | Q(title__icontains=q)).select_related("author")
                 .order_by("-created_at")[:5])
        return Response({
            "people": [person(p, request) for p in people],
            "events": [{"id": e.id, "title": e.title, "starts_at": e.starts_at, "kind": e.kind} for e in events],
            "groups": [{"id": g.id, "name": g.name, "place": g.gathering_place.name, "is_private": g.is_private} for g in groups],
            "classes": [{"id": c.id, "title": c.title} for c in classes],
            "posts": [{"id": p.id, "title": p.title, "text": p.text[:140], "author": p.author.display_name} for p in posts],
        })


class Badges(APIView):
    """GET /api/badges/ unread counts for the top bar: notifications, messages, connection requests."""

    permission_classes = PERMS

    def get(self, request):
        u = request.user
        return Response({
            "notifications": Notification.objects.filter(user=u, read_at__isnull=True).count(),
            "messages": Message.objects.filter(conversation__in=_my_conversations(u), read_at__isnull=True).exclude(sender=u).count(),
            "requests": Connection.objects.filter(addressee=u, status=Connection.Status.PENDING).count(),
        })


def _my_conversations(u):
    from messaging.models import Conversation
    return Conversation.objects.filter(Q(user_a=u) | Q(user_b=u)).values("id")


class LeaderDashboard(APIView):
    """GET /api/leader/dashboard/ what needs attention, this week vs last, upcoming events with fill, recent activity."""

    permission_classes = PERMS

    def get(self, request):
        u = request.user
        places = scoped_places(u, EVENT_MANAGER_ROLES)
        if not any(qs.exists() for qs in places.values()):
            return Response({"detail": "The dashboard is for leaders."}, status=403)
        now = timezone.now()
        week, prev = now - timedelta(days=7), now - timedelta(days=14)
        gps = places["gathering_place"]
        managed = Event.objects.filter(event_rules.manage_q(u))
        regs = Registration.objects.filter(event__in=managed)
        checks = CheckIn.objects.filter(event__in=managed)
        people = User.objects.filter(Q(ward__in=places["ward"]) | Q(home_gathering_place__in=gps)).distinct()

        posts, comments = moderated_targets(u, Report.Target.POST), moderated_targets(u, Report.Target.COMMENT)
        reports = Report.objects.filter(
            Q(target_type=Report.Target.POST, target_id__in=posts.values("id")) | Q(target_type=Report.Target.COMMENT, target_id__in=comments.values("id")),
            status=Report.Status.OPEN).count()
        wards = approvable_wards(u)
        attention = [
            {"key": "approvals", "label": "Members to approve", "count": pending_members_for(u).count(), "href": "/leader/approvals"},
            {"key": "requests", "label": "Transfers, member and name requests",
             "count": WardChange.objects.filter(status="pending", target_ward__in=wards).count()
                      + MemberConversion.objects.filter(status="pending", target_ward__in=wards).count()
                      + name_changes_for(u).count(), "href": "/leader/approvals"},
            {"key": "moderation", "label": "Reports and posts to review",
             "count": reports + posts.filter(status=ContentStatus.PENDING_REVIEW).count()
                      + moderated_message_reports(u).filter(status="open").count(), "href": "/leader/moderation"},
            {"key": "registrations", "label": "Registrations waiting", "count": regs.filter(status=R.PENDING, event__ends_at__gte=now).count(), "href": "/leader#events"},
            {"key": "payments", "label": "Payments to confirm", "count": Payment.objects.filter(registration__event__in=managed, status="submitted").count(), "href": "/leader#events"},
            {"key": "hours", "label": "Service hours to approve", "count": ServiceHours.objects.filter(gathering_place__in=gps, status="pending").exclude(user=u).count(), "href": "/leader/service"},
            {"key": "listings", "label": "Businesses and mentors", "count": Business.objects.filter(gathering_place__in=gps, status=Review.PENDING).exclude(owner=u).count()
                      + MentorProfile.objects.filter(gathering_place__in=gps, status=Review.PENDING).exclude(user=u).count(), "href": "/leader/listings"},
        ]

        def trend(qs, field):
            return {"now": qs.filter(**{f"{field}__gte": week}).count(), "before": qs.filter(**{f"{field}__gte": prev, f"{field}__lt": week}).count()}

        upcoming = (managed.filter(ends_at__gte=now).exclude(status=Event.Status.CANCELLED)
                    .annotate(confirmed=Count("registrations", filter=Q(registrations__status=R.CONFIRMED), distinct=True),
                              waiting=Count("registrations", filter=Q(registrations__status=R.PENDING), distinct=True),
                              waitlist=Count("registrations", filter=Q(registrations__status=R.WAITLIST), distinct=True))
                    .order_by("starts_at")[:8])

        activity = []
        for r in regs.filter(created_at__gte=week).select_related("user", "event").order_by("-created_at")[:8]:
            activity.append({"at": r.created_at, "kind": "registration", "text": f"{r.user.display_name} registered for {r.event.title}", "href": f"/leader/events/{r.event_id}"})
        for c in checks.filter(checked_in_at__gte=week).select_related("user", "event").order_by("-checked_in_at")[:8]:
            activity.append({"at": c.checked_in_at, "kind": "checkin", "text": f"{c.user.display_name} checked in at {c.event.title}", "href": f"/leader/events/{c.event_id}"})
        for p in people.filter(created_at__gte=week).order_by("-created_at")[:8]:
            activity.append({"at": p.created_at, "kind": "signup", "text": f"{p.display_name or 'Someone new'} joined", "href": "/leader/newcomers"})
        activity.sort(key=lambda a: a["at"], reverse=True)

        return Response({
            "attention": attention,
            "week": {
                "registrations": trend(regs, "created_at"),
                "checkins": trend(checks, "checked_in_at"),
                "signups": trend(people, "created_at"),
            },
            "upcoming": [{
                "id": e.id, "title": e.title, "kind": e.kind, "status": e.status, "starts_at": e.starts_at, "capacity": e.capacity,
                "confirmed": e.confirmed, "waiting": e.waiting, "waitlist": e.waitlist,
            } for e in upcoming],
            "activity": activity[:12],
        })
