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
