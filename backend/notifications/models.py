from django.conf import settings
from django.db import models

from org.models import TimeStamped


class Notification(TimeStamped):
    """In-app notification and delivery outbox: rows with delivered_at=NULL are pushed by `manage.py notify_tick`."""

    class Type(models.TextChoices):
        MEMBER_APPROVED = "member_approved"
        MEMBER_REJECTED = "member_rejected"
        REGISTRATION = "registration"
        EVENT_CANCELLED = "event_cancelled"
        EVENT_REMINDER = "event_reminder"
        ANNOUNCEMENT = "announcement"
        COMMENT = "comment"
        REPORT_OUTCOME = "report_outcome"
        CONTENT_HIDDEN = "content_hidden"
        ACCOUNT = "account"
        MESSAGE = "message"
        CONNECTION = "connection"
        BIRTHDAY = "birthday"
        COME_FOLLOW_ME = "come_follow_me"
        CHURCH_BROADCAST = "church_broadcast"
        CLASS = "class"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications")
    type = models.CharField(max_length=20, choices=Type.choices)
    title = models.CharField(max_length=120)
    body = models.CharField(max_length=300, blank=True)
    link = models.CharField(max_length=200, blank=True, help_text="Frontend path, e.g. /events/<id>")
    read_at = models.DateTimeField(null=True, blank=True)
    sms_fallback = models.BooleanField(default=False, help_text="Send SMS if no push reached the user")
    delivered_at = models.DateTimeField(null=True, blank=True)
    sent_push = models.BooleanField(default=False)
    sent_sms = models.BooleanField(default=False)

    class Meta:
        indexes = [
            models.Index(fields=["user", "-created_at"]),
            models.Index(fields=["delivered_at", "created_at"]),
        ]


class PushSubscription(TimeStamped):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="push_subscriptions")
    endpoint = models.URLField(max_length=500, unique=True)
    keys = models.JSONField(help_text='{"p256dh": ..., "auth": ...}')
    user_agent = models.CharField(max_length=255, blank=True)


class EventReminder(TimeStamped):
    """Marks a reminder as sent so a cron re-run never sends it twice."""

    class Kind(models.TextChoices):
        DAY_BEFORE = "24h"
        TWO_HOURS = "2h"

    event = models.ForeignKey("events.Event", on_delete=models.CASCADE, related_name="+")
    kind = models.CharField(max_length=4, choices=Kind.choices)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["event", "kind"], name="one_reminder_per_kind")]
