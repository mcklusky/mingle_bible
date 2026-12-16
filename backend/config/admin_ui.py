"""Admin theme callbacks for django-unfold: sidebar, badges, branding and the dashboard (decision 065)."""
import json
from datetime import timedelta

from django.apps import apps
from django.conf import settings
from django.db.models import Count
from django.db.models.functions import TruncWeek
from django.templatetags.static import static
from django.urls import reverse
from django.utils import timezone

# Sidebar sections: (title, [(app_label.model_name, title, Material Symbols icon), ...]).
SECTIONS = [
    ("People", [
        ("accounts.user", "Members", "person"),
        ("accounts.memberapproval", "Member approvals", "how_to_reg"),
        ("accounts.wardchange", "Ward changes", "swap_horiz"),
        ("accounts.memberconversion", "Friend to member", "published_with_changes"),
        ("accounts.namechange", "Name changes", "badge"),
        ("accounts.roleassignment", "Leader roles", "admin_panel_settings"),
        ("accounts.interest", "Interests", "interests"),
    ]),
    ("Organisation", [
        ("org.country", "Countries", "public"),
        ("org.region", "Regions", "map"),
        ("org.stake", "Stakes", "account_tree"),
        ("org.ward", "Wards & branches", "home_work"),
        ("org.gatheringplace", "Gathering places", "location_city"),
    ]),
    ("Events", [
        ("events.event", "Events", "event"),
    ]),
    ("Community", [
        ("community.post", "Posts", "dynamic_feed"),
        ("community.comment", "Comments", "chat_bubble"),
        ("community.group", "Groups", "diversity_3"),
        ("notifications.notification", "Notifications", "notifications"),
    ]),
    ("Messaging", [
        ("messaging.connection", "Connections", "handshake"),
        ("messaging.block", "Blocks", "block"),
        ("messaging.messagereport", "Message reports", "report"),
    ]),
    ("Learning", [
        ("learning.course", "Courses", "school"),
        ("learning.enrollment", "Enrolments", "assignment_ind"),
        ("learning.quiz", "Quizzes", "quiz"),
        ("learning.attempt", "Quiz attempts", "fact_check"),
        ("learning.certificate", "Certificates", "workspace_premium"),
        ("scriptures.book", "Scriptures", "menu_book"),
    ]),
    ("Faith & service", [
        ("faith.servicehours", "Service hours", "volunteer_activism"),
        ("faith.familyhistorylog", "Family history", "family_restroom"),
    ]),
    ("Growth", [
        ("growth.opportunity", "Opportunities", "work"),
        ("growth.business", "Businesses", "storefront"),
        ("growth.mentorprofile", "Mentors", "co_present"),
        ("growth.mentorship", "Mentorships", "diversity_1"),
        ("growth.buddy", "Buddies", "group"),
        ("growth.buddyvolunteer", "Buddy volunteers", "emoji_people"),
    ]),
    ("Moderation", [
        ("moderation.report", "Reports", "flag"),
        ("moderation.feedback", "Pilot feedback", "feedback"),
        ("moderation.auditlog", "Audit log", "history"),
    ]),
    ("System", [
        ("assist.assistuse", "AI helper use", "smart_toy"),
        ("auth.group", "Permission groups", "shield"),
    ]),
]

# Queues someone must act on: model label -> the status value that means "waiting".
QUEUES = {
    "accounts.user": "pending",
    "accounts.wardchange": "pending",
    "accounts.memberconversion": "pending",
    "accounts.namechange": "pending",
    "faith.servicehours": "pending",
    "moderation.report": "open",
    "messaging.messagereport": "open",
}


def _can_view(user, label):
    app_label, model_name = label.split(".")
    return user.has_perm(f"{app_label}.view_{model_name}") or user.has_perm(f"{app_label}.change_{model_name}")


def _changelist(label):
    app_label, model_name = label.split(".")
    return reverse(f"admin:{app_label}_{model_name}_changelist")


def queue_counts(user):
    """Open items per queue the user may see; models they cannot view are left out."""
    return {
        label: apps.get_model(label).objects.filter(status=status).count()
        for label, status in QUEUES.items()
        if _can_view(user, label)
    }


def navigation(request):
    counts = queue_counts(request.user)
    groups = [{"items": [{"title": "Dashboard", "icon": "space_dashboard", "link": reverse("admin:index")}]}]
    for title, entries in SECTIONS:
        items = [
            {
                "title": name,
                "icon": icon,
                "link": _changelist(label),
                "badge": counts.get(label) or "",
                "badge_variant": "warning",
            }
            for label, name, icon in entries
            if _can_view(request.user, label)
        ]
        if items:
            groups.append({"title": title, "separator": True, "collapsible": True, "items": items})
    return groups


def logo_light(request):
    return static("brand/mingle-bible-logo.webp")


def logo_dark(request):
    return static("brand/logo-white.webp")


def favicons(request):
    return [{"rel": "icon", "sizes": "32x32", "type": "image/png", "href": static("brand/favicon-32.png")}]


def styles(request):
    return static("admin/mingle-admin.css")


def environment(request):
    return ["Development", "info"] if settings.DEBUG else ["Live", "success"]


def _weekly_signups(User, weeks=12):
    start = timezone.localdate() - timedelta(weeks=weeks - 1)
    start -= timedelta(days=start.weekday())  # Monday, to match TruncWeek
    rows = (
        User.objects.filter(created_at__date__gte=start)
        .annotate(week=TruncWeek("created_at"))
        .values("week")
        .annotate(n=Count("id"))
    )
    by_week = {row["week"].date(): row["n"] for row in rows}
    days = [start + timedelta(weeks=i) for i in range(weeks)]
    return [d.strftime("%d %b") for d in days], [by_week.get(d, 0) for d in days]


def dashboard(request, context):
    user = request.user
    User = apps.get_model("accounts.user")
    Event = apps.get_model("events.event")
    Post = apps.get_model("community.post")
    AuditLog = apps.get_model("moderation.auditlog")
    now = timezone.now()
    names = {label: name for _, entries in SECTIONS for label, name, _ in entries}

    counts = queue_counts(user)
    queues = [
        {"title": names[label], "count": n, "link": f"{_changelist(label)}?status__exact={QUEUES[label]}"}
        for label, n in counts.items()
    ]

    stats, chart, members, events, activity = [], None, [], [], []
    if _can_view(user, "accounts.user"):
        active = User.objects.filter(status=User.Status.ACTIVE)
        stats += [
            {"title": "Active members", "value": active.count(), "icon": "groups"},
            {"title": "Joined in the last 30 days", "value": User.objects.filter(created_at__gte=now - timedelta(days=30)).count(), "icon": "person_add"},
        ]
        labels, values = _weekly_signups(User)
        chart = json.dumps({
            "labels": labels,
            "datasets": [{"label": "Sign-ups", "data": values, "backgroundColor": "#ff6a00", "maxBarThickness": 18}],
        })
        members = list(User.objects.order_by("-created_at")[:6])
    if _can_view(user, "events.event"):
        upcoming = Event.objects.filter(status=Event.Status.PUBLISHED, starts_at__gte=now)
        stats.append({"title": "Upcoming events", "value": upcoming.count(), "icon": "event"})
        events = list(upcoming.select_related("gathering_place").order_by("starts_at")[:5])
    if _can_view(user, "community.post"):
        stats.append({"title": "Posts this week", "value": Post.objects.filter(created_at__gte=now - timedelta(days=7)).count(), "icon": "dynamic_feed"})
    if _can_view(user, "moderation.feedback"):
        Feedback = apps.get_model("moderation.feedback")
        stats.append({"title": "Pilot feedback", "value": Feedback.objects.count(), "icon": "feedback", "link": _changelist("moderation.feedback")})
    if _can_view(user, "moderation.auditlog"):
        activity = [
            {"who": str(a.actor) if a.actor else "System", "what": a.action.replace("_", " ").capitalize(),
             "kind": a.object_type, "when": a.created_at}
            for a in AuditLog.objects.select_related("actor")[:8]
        ]

    actions = [
        (label, text, icon, suffix)
        for label, text, icon, suffix in [
            ("events.event", "New event", "add", "add/"),
            ("accounts.user", "Review members", "how_to_reg", "?status__exact=pending"),
            ("moderation.report", "Open reports", "flag", "?status__exact=open"),
            ("org.gatheringplace", "Gathering places", "location_city", ""),
        ]
        if _can_view(user, label)
    ]
    context.update({
        "greeting_name": user.first_name or user.display_name or "",
        "today": timezone.localdate(),
        "queues": queues,
        "queue_total": sum(counts.values()),
        "stats": stats,
        "signup_chart": chart,
        "recent_members": members,
        "upcoming_events": events,
        "activity": activity,
        "quick_actions": [{"title": t, "icon": i, "link": _changelist(lb) + s} for lb, t, i, s in actions],
    })
    return context
