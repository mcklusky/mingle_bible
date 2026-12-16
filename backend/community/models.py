from django.conf import settings
from django.db import models
from django.db.models import Q

from org.models import GatheringPlace, TimeStamped


class ContentStatus(models.TextChoices):
    VISIBLE = "visible"
    PENDING_REVIEW = "pending_review"
    HIDDEN = "hidden"
    DELETED = "deleted"


class Post(TimeStamped):
    class Feed(models.TextChoices):
        GATHERING_PLACE = "gathering_place"
        WARD = "ward"
        STAKE = "stake"
        GROUP = "group"
        COURSE = "course"  # class discussion thread (learning)

    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="posts")
    feed_type = models.CharField(max_length=20, choices=Feed.choices)
    feed_id = models.UUIDField()
    class Topic(models.TextChoices):
        NONE = "", "Post"
        STUDY = "study", "Come Follow Me"
        DEVOTIONAL = "devotional", "Devotional thought"
        SPOTLIGHT = "spotlight", "Member spotlight"

    topic = models.CharField(max_length=12, choices=Topic.choices, blank=True, default="",
                             help_text="Leader-only: study threads, devotional thoughts and spotlights, listed across feeds")
    title = models.CharField(max_length=120, blank=True)
    text = models.TextField(blank=True)
    is_announcement = models.BooleanField(default=False)
    is_pinned = models.BooleanField(default=False)
    status = models.CharField(max_length=20, choices=ContentStatus.choices, default=ContentStatus.VISIBLE)

    class Meta:
        indexes = [models.Index(fields=["feed_type", "feed_id", "created_at"])]


class PostImage(TimeStamped):
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="images")
    file = models.ImageField(upload_to="posts/", width_field="width", height_field="height")
    width = models.PositiveIntegerField(null=True)
    height = models.PositiveIntegerField(null=True)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order"]


class Comment(TimeStamped):
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="comments")
    text = models.TextField()
    status = models.CharField(max_length=20, choices=ContentStatus.choices, default=ContentStatus.VISIBLE)

    class Meta:
        ordering = ["created_at"]


class Reaction(TimeStamped):
    class Type(models.TextChoices):
        LIKE = "like"
        LOVE = "love"
        PRAY = "pray"
        CELEBRATE = "celebrate"
        CARE = "care"
        HAHA = "haha"
        WOW = "wow"
        SAD = "sad"

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="reactions")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reactions")
    type = models.CharField(max_length=10, choices=Type.choices)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "post"], name="one_reaction_per_user_post")]


class Group(TimeStamped):
    gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.PROTECT, related_name="groups")
    name = models.CharField(max_length=80)
    description = models.TextField(blank=True)
    is_private = models.BooleanField(default=False, help_text="People must request approval to join this group")
    cover_image = models.ImageField(upload_to="groups/", null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
    members = models.ManyToManyField(settings.AUTH_USER_MODEL, through="GroupMembership", related_name="interest_groups")

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["gathering_place", "name"], name="uniq_group_name_per_place")]

    def __str__(self):
        return self.name


class GroupMembership(TimeStamped):
    class Role(models.TextChoices):
        MEMBER = "member"
        ADMIN = "admin"

    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="group_memberships")
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.MEMBER)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["group", "user"], name="one_membership_per_group")]


class GroupJoinRequest(TimeStamped):
    class Status(models.TextChoices):
        PENDING = "pending"
        APPROVED = "approved"
        REJECTED = "rejected"
        CANCELLED = "cancelled"

    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="join_requests")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="group_join_requests")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="reviewed_group_join_requests")
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["created_at"]
        constraints = [models.UniqueConstraint(
            fields=["group", "user"], condition=Q(status="pending"), name="one_pending_group_join_request"
        )]


class BirthdayWish(TimeStamped):
    """One "happy birthday" from one member to another, at most once a year."""

    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="birthday_wishes")
    year = models.PositiveSmallIntegerField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["sender", "recipient", "year"], name="one_wish_a_year")]


class StatusUpdate(TimeStamped):
    """A photo or short text that disappears after 24 hours (like a WhatsApp status).
    Seen by people at the author's gathering place and the author's connections."""

    LIFETIME_HOURS = 24

    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="status_updates")
    gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.CASCADE, null=True, related_name="+")
    text = models.CharField(max_length=200, blank=True)
    file = models.ImageField(upload_to="statuses/", null=True, blank=True)
    background = models.CharField(max_length=7, default="#0a2463")
    expires_at = models.DateTimeField(db_index=True)
    status = models.CharField(max_length=20, choices=ContentStatus.choices, default=ContentStatus.VISIBLE)

    class Meta:
        ordering = ["created_at"]
