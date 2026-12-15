from django.conf import settings
from django.db import models
from django.db.models import F, Q

from org.models import GatheringPlace, TimeStamped

USER = settings.AUTH_USER_MODEL


class Review(models.TextChoices):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class Opportunity(TimeStamped):
    """Career hub post by a leader: job, internship, scholarship, training or a useful resource. Seen by every member."""

    class Kind(models.TextChoices):
        JOB = "job"
        INTERNSHIP = "internship"
        SCHOLARSHIP = "scholarship"
        TRAINING = "training"
        RESOURCE = "resource"

    kind = models.CharField(max_length=12, choices=Kind.choices)
    title = models.CharField(max_length=120)
    organisation = models.CharField(max_length=120, blank=True)
    description = models.TextField(max_length=3000)
    link = models.URLField(blank=True)
    location = models.CharField(max_length=120, blank=True)
    closes_on = models.DateField(null=True, blank=True)
    gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.CASCADE, related_name="+")
    created_by = models.ForeignKey(USER, on_delete=models.SET_NULL, null=True, related_name="+")

    class Meta:
        verbose_name_plural = "opportunities"
        ordering = ["-created_at"]


class Business(TimeStamped):
    """Member-owned business in the directory. Listed once a leader of the owner's gathering place approves it."""

    owner = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="businesses")
    name = models.CharField(max_length=120)
    category = models.CharField(max_length=60)
    description = models.CharField(max_length=600)
    location = models.CharField(max_length=120, blank=True)
    contact_phone = models.CharField(max_length=20, blank=True)
    website = models.URLField(blank=True)
    gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.PROTECT, related_name="+")
    status = models.CharField(max_length=10, choices=Review.choices, default=Review.PENDING)

    class Meta:
        verbose_name_plural = "businesses"
        ordering = ["name"]


class MentorProfile(TimeStamped):
    """A member offering to mentor. Shown to others once a leader approves it."""

    user = models.OneToOneField(USER, on_delete=models.CASCADE, related_name="mentor_profile")
    topics = models.CharField(max_length=200, help_text="Comma-separated, e.g. Careers, Mission prep, Study")
    bio = models.CharField(max_length=600)
    available = models.BooleanField(default=True)
    gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.PROTECT, related_name="+")
    status = models.CharField(max_length=10, choices=Review.choices, default=Review.PENDING)


class Mentorship(TimeStamped):
    class Status(models.TextChoices):
        REQUESTED = "requested"
        ACTIVE = "active"
        DECLINED = "declined"
        ENDED = "ended"

    mentor = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="mentees")
    mentee = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="mentors")
    topic = models.CharField(max_length=80)
    message = models.CharField(max_length=500, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.REQUESTED)

    class Meta:
        ordering = ["-created_at"]
        constraints = [models.CheckConstraint(condition=~Q(mentor=F("mentee")), name="no_self_mentorship")]


class BuddyVolunteer(TimeStamped):
    """An approved member willing to welcome newcomers."""

    user = models.OneToOneField(USER, on_delete=models.CASCADE, related_name="buddy_volunteer")


class Buddy(TimeStamped):
    """A leader pairs a newcomer (new member or friend) with a volunteer for their first months."""

    newcomer = models.OneToOneField(USER, on_delete=models.CASCADE, related_name="buddy")
    buddy = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="buddy_of")
    assigned_by = models.ForeignKey(USER, on_delete=models.SET_NULL, null=True, related_name="+")

    class Meta:
        verbose_name_plural = "buddies"
        constraints = [models.CheckConstraint(condition=~Q(newcomer=F("buddy")), name="no_self_buddy")]
