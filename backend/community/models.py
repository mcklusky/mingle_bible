from django.conf import settings
from django.db import models

from org.models import TimeStamped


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
        # "group" arrives with groups (build step 6)

    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="posts")
    feed_type = models.CharField(max_length=20, choices=Feed.choices)
    feed_id = models.UUIDField()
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

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="reactions")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reactions")
    type = models.CharField(max_length=10, choices=Type.choices)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "post"], name="one_reaction_per_user_post")]
