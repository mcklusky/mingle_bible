import uuid

from django.db import models


class TimeStamped(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Country(TimeStamped):
    name = models.CharField(max_length=100)
    code = models.CharField(max_length=2, unique=True)
    timezone = models.CharField(max_length=64, default="Africa/Accra")
    currency = models.CharField(max_length=3, default="GHS")

    class Meta:
        verbose_name_plural = "countries"
        ordering = ["name"]

    def __str__(self):
        return self.name


class Region(TimeStamped):
    country = models.ForeignKey(Country, on_delete=models.PROTECT, related_name="regions")
    name = models.CharField(max_length=100)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["country", "name"], name="uniq_region_per_country")]

    def __str__(self):
        return self.name


class Stake(TimeStamped):
    class Type(models.TextChoices):
        STAKE = "stake"
        DISTRICT = "district"

    region = models.ForeignKey(Region, on_delete=models.PROTECT, related_name="stakes")
    name = models.CharField(max_length=100)
    type = models.CharField(max_length=10, choices=Type.choices, default=Type.STAKE)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Ward(TimeStamped):
    class Type(models.TextChoices):
        WARD = "ward"
        BRANCH = "branch"

    stake = models.ForeignKey(Stake, on_delete=models.PROTECT, related_name="wards")
    name = models.CharField(max_length=100)
    type = models.CharField(max_length=10, choices=Type.choices, default=Type.WARD)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.stake})"


class GatheringPlace(TimeStamped):
    name = models.CharField(max_length=120)
    address = models.CharField(max_length=255, blank=True)
    gps_lat = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    gps_lng = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    email = models.EmailField(blank=True)
    about = models.TextField(blank=True)
    cover_image = models.ImageField(upload_to="gathering_places/", null=True, blank=True)
    is_active = models.BooleanField(default=True)
    stakes = models.ManyToManyField(Stake, related_name="gathering_places", blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name
