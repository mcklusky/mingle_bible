from django import template
from django.utils import timezone

from accounts.models import MemberConversion, User, WardChange
from events.models import Event
from moderation.models import Feedback, Report

register = template.Library()


@register.simple_tag(takes_context=True)
def dashboard_counts(context):
    user = context["request"].user
    models = {
        "pending_users": User,
        "ward_changes": WardChange,
        "member_conversions": MemberConversion,
        "open_reports": Report,
        "feedback": Feedback,
        "upcoming_events": Event,
    }
    counts = {}
    for key, model in models.items():
        opts = model._meta
        allowed = user.has_perm(f"{opts.app_label}.view_{opts.model_name}") or user.has_perm(
            f"{opts.app_label}.change_{opts.model_name}"
        )
        counts[key] = None if not allowed else 0

    if counts["pending_users"] is not None:
        counts["pending_users"] = User.objects.filter(status=User.Status.PENDING).count()
    if counts["ward_changes"] is not None:
        counts["ward_changes"] = WardChange.objects.filter(status=WardChange.Status.PENDING).count()
    if counts["member_conversions"] is not None:
        counts["member_conversions"] = MemberConversion.objects.filter(status=MemberConversion.Status.PENDING).count()
    if counts["open_reports"] is not None:
        counts["open_reports"] = Report.objects.filter(status=Report.Status.OPEN).count()
    if counts["feedback"] is not None:
        counts["feedback"] = Feedback.objects.count()
    if counts["upcoming_events"] is not None:
        counts["upcoming_events"] = Event.objects.filter(
            status=Event.Status.PUBLISHED, starts_at__gte=timezone.now()
        ).count()
    return counts
