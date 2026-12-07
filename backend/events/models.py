from django.conf import settings
from django.db import models
from django.db.models import Q

from org.models import GatheringPlace, TimeStamped


class Event(TimeStamped):
    class Audience(models.TextChoices):
        WARD = "ward"
        STAKE = "stake"
        GATHERING_PLACE = "gathering_place"
        NATIONAL = "national"  # audience_scope_id is the country

    class Status(models.TextChoices):
        DRAFT = "draft"
        PUBLISHED = "published"
        CANCELLED = "cancelled"
        COMPLETED = "completed"

    class Kind(models.TextChoices):
        ACTIVITY = "activity"
        SERVICE = "service", "Service project"
        TEMPLE_TRIP = "temple_trip", "Temple trip"
        DEVOTIONAL = "devotional"

    kind = models.CharField(max_length=12, choices=Kind.choices, default=Kind.ACTIVITY)
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    pickup_points = models.JSONField(default=list, blank=True, help_text='Transport pickup points, e.g. ["Osu chapel", "Madina junction"]')
    gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.PROTECT, related_name="events")
    audience_scope = models.CharField(max_length=20, choices=Audience.choices)
    audience_scope_id = models.UUIDField()
    friends_welcome = models.BooleanField(default=True)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    venue_name = models.CharField(max_length=120, blank=True)
    venue_address = models.CharField(max_length=255, blank=True)
    map_url = models.URLField(blank=True)
    capacity = models.PositiveIntegerField(null=True, blank=True)
    registration_deadline = models.DateTimeField(null=True, blank=True)
    requires_approval = models.BooleanField(default=False)
    cost_text = models.CharField(max_length=120, blank=True)
    requirements = models.TextField(blank=True)
    cover_image = models.ImageField(upload_to="events/", null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")

    class Meta:
        ordering = ["starts_at"]
        indexes = [models.Index(fields=["gathering_place", "starts_at"])]
        constraints = [
            models.CheckConstraint(condition=Q(ends_at__gt=models.F("starts_at")), name="event_ends_after_start"),
        ]

    def __str__(self):
        return self.title

    @property
    def registration_closes_at(self):
        return self.registration_deadline or self.starts_at


class Registration(TimeStamped):
    class Status(models.TextChoices):
        PENDING = "pending"
        CONFIRMED = "confirmed"
        REJECTED = "rejected"
        CANCELLED = "cancelled"
        WAITLIST = "waitlist"

    ACTIVE = [Status.PENDING, Status.CONFIRMED, Status.WAITLIST]

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="registrations")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="registrations")
    status = models.CharField(max_length=10, choices=Status.choices)
    pickup_point = models.CharField(max_length=80, blank=True)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        constraints = [models.UniqueConstraint(fields=["event", "user"], name="one_registration_per_user")]
        indexes = [models.Index(fields=["event", "status"])]


class CheckIn(TimeStamped):
    """Attendance. One per registration; the unique constraints are the last line against double scans."""

    class Method(models.TextChoices):
        QR = "qr"
        MANUAL = "manual"

    registration = models.OneToOneField(Registration, on_delete=models.CASCADE, related_name="check_in")
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="check_ins")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="check_ins")
    checked_in_at = models.DateTimeField()
    checked_in_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    method = models.CharField(max_length=10, choices=Method.choices)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["event", "user"], name="one_check_in_per_user")]
