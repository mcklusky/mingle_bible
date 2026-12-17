from django.conf import settings
from django.db import models
from django.db.models import Q

from org.models import GatheringPlace, TimeStamped


class Event(TimeStamped):
    class Audience(models.TextChoices):
        WARD = "ward"
        STAKE = "stake"
        REGION = "region", "Region (several stakes)"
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
        CONFERENCE = "conference"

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
    price = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True, help_text="GHS; empty means free")
    momo_number = models.CharField(max_length=20, blank=True, help_text="Mobile Money number members pay to")
    momo_name = models.CharField(max_length=80, blank=True, help_text="Name the MoMo number is registered to")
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


class Payment(TimeStamped):
    """Payment for a paid event (decision 032). A member sends Mobile Money and submits the transaction ID;
    a leader confirms it against their MoMo statement. Leaders can also record cash."""

    class Method(models.TextChoices):
        MOMO = "momo"
        CASH = "cash"

    class Status(models.TextChoices):
        SUBMITTED = "submitted"
        CONFIRMED = "confirmed"
        REJECTED = "rejected"

    registration = models.OneToOneField(Registration, on_delete=models.CASCADE, related_name="payment")
    amount = models.DecimalField(max_digits=8, decimal_places=2)
    method = models.CharField(max_length=5, choices=Method.choices, default=Method.MOMO)
    reference = models.CharField(max_length=40, blank=True, help_text="MoMo transaction ID")
    payer_phone = models.CharField(max_length=20, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.SUBMITTED)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")


class AgendaItem(TimeStamped):
    """One slot in an event's programme (conferences: sessions, workshops, meals)."""

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="agenda")
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField(null=True, blank=True)
    title = models.CharField(max_length=120)
    speaker = models.CharField(max_length=120, blank=True)
    room = models.CharField(max_length=80, blank=True)

    class Meta:
        ordering = ["starts_at", "title"]


class EventPhoto(TimeStamped):
    """A photo in an event's album. Shaped like a post (author, text, status) so reports and moderation reuse
    the same pipeline (moderation/views.py)."""

    MAX_PER_PERSON = 20

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="photos")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="event_photos")
    file = models.ImageField(upload_to="events/photos/", width_field="width", height_field="height")
    width = models.PositiveIntegerField(null=True)
    height = models.PositiveIntegerField(null=True)
    text = models.CharField(max_length=200, blank=True, help_text="Caption")
    status = models.CharField(max_length=20, default="visible", help_text="community.ContentStatus value")

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["event", "status", "created_at"])]


class PhotoComment(TimeStamped):
    """A comment on an event photo; one level of replies (a reply to a reply hangs off the same comment)."""

    photo = models.ForeignKey(EventPhoto, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="photo_comments")
    parent = models.ForeignKey("self", on_delete=models.CASCADE, null=True, blank=True, related_name="replies")
    text = models.TextField()
    status = models.CharField(max_length=20, default="visible", help_text="community.ContentStatus value")

    class Meta:
        ordering = ["created_at"]


class PhotoCommentLike(TimeStamped):
    comment = models.ForeignKey(PhotoComment, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["comment", "user"], name="one_like_per_photo_comment_user")]


class EventPhotoLike(TimeStamped):
    photo = models.ForeignKey(EventPhoto, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["photo", "user"], name="one_like_per_event_photo_user")]
