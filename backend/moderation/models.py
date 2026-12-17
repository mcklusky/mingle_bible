from django.conf import settings
from django.db import models

from org.models import TimeStamped


class AuditLog(TimeStamped):
    """Append-only record of approvals, moderation and role changes."""

    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
    action = models.CharField(max_length=50)
    object_type = models.CharField(max_length=50)
    object_id = models.UUIDField()
    data = models.JSONField(default=dict, blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["object_type", "object_id"])]

    def __str__(self):
        return f"{self.actor} {self.action} {self.object_type}:{self.object_id}"


def audit(request, action, obj, **data):
    return AuditLog.objects.create(
        actor=request.user,
        action=action,
        object_type=obj._meta.model_name,
        object_id=obj.pk,
        data=data,
        ip=request.META.get("REMOTE_ADDR"),
    )


class Report(TimeStamped):
    class Target(models.TextChoices):
        POST = "post"
        COMMENT = "comment"
        PHOTO = "photo"
        STATUS = "status"
        REEL = "reel"
        REEL_COMMENT = "reel_cmt", "Reel comment"
        STATUS_COMMENT = "status_cmt", "Status comment"
        PHOTO_COMMENT = "photo_cmt", "Photo comment"

    class Reason(models.TextChoices):
        INAPPROPRIATE = "inappropriate", "Inappropriate language or images"
        HARASSMENT = "harassment", "Harassment or bullying"
        DATING = "dating", "Dating or romantic requests"
        PERSONAL_INFO = "personal_info", "Someone's personal information"
        SPAM = "spam", "Spam, scam or selling"
        IMPERSONATION = "impersonation", "Pretending to be someone else"
        FALSE_INFO = "false_info", "False or harmful information"
        OTHER = "other"

    class Status(models.TextChoices):
        OPEN = "open"
        ACTIONED = "actioned"
        DISMISSED = "dismissed"

    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reports_filed")
    target_type = models.CharField(max_length=10, choices=Target.choices)
    target_id = models.UUIDField()
    reason = models.CharField(max_length=20, choices=Reason.choices)
    text = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    handled_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    handled_at = models.DateTimeField(null=True, blank=True)
    outcome = models.TextField(blank=True)

    class Meta:
        indexes = [models.Index(fields=["target_type", "target_id", "status"])]
        constraints = [
            models.UniqueConstraint(
                fields=["reporter", "target_type", "target_id"],
                condition=models.Q(status="open"),
                name="one_open_report_per_reporter_target",
            )
        ]


class Feedback(TimeStamped):
    """Pilot feedback from the in-app form; read by admins in /admin/."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
    message = models.TextField()
    page = models.CharField(max_length=200, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)

    class Meta:
        verbose_name_plural = "feedback"
        ordering = ["-created_at"]

    def __str__(self):
        return self.message[:60]
