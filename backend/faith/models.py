from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from events.models import Event
from org.models import GatheringPlace, TimeStamped


class ServiceHours(TimeStamped):
    """Hours a member gave in service. Hours at a service project they were checked in to are approved at once;
    anything else waits for a leader of their gathering place."""

    class Status(models.TextChoices):
        PENDING = "pending"
        APPROVED = "approved"
        REJECTED = "rejected"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="service_hours")
    event = models.ForeignKey(Event, on_delete=models.SET_NULL, null=True, blank=True, related_name="service_hours")
    gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.PROTECT, related_name="+",
                                        help_text="Whose leaders approve it: the event's place, else the member's home place")
    date = models.DateField()
    hours = models.DecimalField(max_digits=4, decimal_places=1,
                                validators=[MinValueValidator(Decimal("0.5")), MaxValueValidator(Decimal("24"))])
    description = models.CharField(max_length=300)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")

    class Meta:
        ordering = ["-date", "-created_at"]
