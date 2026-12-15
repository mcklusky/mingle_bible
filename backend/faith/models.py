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
        verbose_name_plural = "service hours"
        ordering = ["-date", "-created_at"]


class Ancestor(TimeStamped):
    """One person in a member's 5-generation fan chart, by Ahnentafel number: 2 father, 3 mother,
    4–7 grandparents, 8–15 great-grandparents, 16–31 great-great-grandparents (even = father's side of each couple).
    Private to the member; nobody else can read it."""

    MAX_POSITION = 31

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="ancestors")
    position = models.PositiveSmallIntegerField(validators=[MinValueValidator(2), MaxValueValidator(MAX_POSITION)])
    name = models.CharField(max_length=120)
    birth_year = models.PositiveSmallIntegerField(null=True, blank=True)
    death_year = models.PositiveSmallIntegerField(null=True, blank=True)
    place = models.CharField(max_length=120, blank=True)
    temple_done = models.BooleanField(default=False, help_text="Their temple ordinances are complete")

    class Meta:
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["user", "position"], name="one_ancestor_per_position")]


class FamilyHistoryLog(TimeStamped):
    """Family history work a member did. Self-reported and never reviewed: it only feeds their own totals
    and anonymous gathering-place totals."""

    class Kind(models.TextChoices):
        INDEXED = "indexed", "Records indexed"
        FOUND = "found", "Ancestors found"
        TEMPLE = "temple", "Names taken to the temple"
        STORY = "story", "Stories or photos saved"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="family_logs")
    gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.PROTECT, related_name="+")
    date = models.DateField()
    kind = models.CharField(max_length=10, choices=Kind.choices)
    count = models.PositiveIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5000)])
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["-date", "-created_at"]
