import uuid

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from community.models import Reaction
from moderation.models import Report
from org.models import TimeStamped

USER = settings.AUTH_USER_MODEL


class Connection(TimeStamped):
    """A request from one person to another; once accepted they can message (07-Safety §5)."""

    class Status(models.TextChoices):
        PENDING = "pending"
        ACCEPTED = "accepted"
        DECLINED = "declined"

    requester = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="connections_sent")
    addressee = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="connections_received")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["requester", "addressee"], name="one_connection_per_pair_direction"),
            models.CheckConstraint(condition=~Q(requester=F("addressee")), name="no_self_connection"),
        ]


class Block(TimeStamped):
    blocker = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="blocks_made")
    blocked = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="blocked_by")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["blocker", "blocked"], name="one_block_per_pair")]


class Conversation(TimeStamped):
    """Always between two people. user_a has the smaller id so each pair has one conversation."""

    user_a = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")
    user_b = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")
    last_message_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user_a", "user_b"], name="one_conversation_per_pair"),
            models.CheckConstraint(condition=Q(user_a__lt=F("user_b")), name="conversation_pair_ordered"),
        ]

    def other(self, user):
        return self.user_b if self.user_a_id == user.id else self.user_a


def chat_photo_path(instance, filename):
    # Private chat photos: a long random name so the link can't be guessed.
    return f"chat/{uuid.uuid4().hex}.webp"


def chat_voice_path(instance, filename):
    # Same idea as photos; keep the recorder's format (webm/ogg from Android, m4a from iPhone).
    return f"chat/voice/{uuid.uuid4().hex}{filename[filename.rfind('.'):]}"


def chat_video_path(instance, filename):
    return f"chat/video/{uuid.uuid4().hex}{filename[filename.rfind('.'):].lower()}"


class Message(TimeStamped):
    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name="messages")
    sender = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="messages_sent")
    text = models.TextField(blank=True)
    image = models.ImageField(upload_to=chat_photo_path, null=True, blank=True)
    audio = models.FileField(upload_to=chat_voice_path, null=True, blank=True)
    audio_seconds = models.PositiveSmallIntegerField(null=True, blank=True)
    # A video is compressed by the worker (process_reels) like a reel; the upload is deleted afterwards.
    video_source = models.FileField(upload_to=chat_video_path, null=True, blank=True)
    video = models.FileField(upload_to=chat_video_path, null=True, blank=True)
    video_poster = models.ImageField(upload_to=chat_video_path, null=True, blank=True)
    video_seconds = models.FloatField(null=True, blank=True)
    video_state = models.CharField(max_length=12, blank=True, help_text="processing, ready or failed")
    read_at = models.DateTimeField(null=True, blank=True)
    reply_to = models.ForeignKey("self", on_delete=models.SET_NULL, null=True, blank=True, related_name="+",
                                 help_text="The earlier message in this chat this one answers")
    hidden = models.BooleanField(default=False, help_text="Hidden by a moderator after a report")

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["conversation", "created_at"])]


class MessageReaction(TimeStamped):
    """One emoji reaction per person per message (either person in the chat)."""

    message = models.ForeignKey(Message, on_delete=models.CASCADE, related_name="reactions")
    user = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")
    type = models.CharField(max_length=10, choices=Reaction.Type.choices)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["message", "user"], name="one_reaction_per_message_user")]


class MessageReport(TimeStamped):
    """A reported message. Moderators see only the reported message, never the whole conversation."""

    class Status(models.TextChoices):
        OPEN = "open"
        ACTIONED = "actioned"
        DISMISSED = "dismissed"

    message = models.ForeignKey(Message, on_delete=models.CASCADE, related_name="reports")
    reporter = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="message_reports")
    reason = models.CharField(max_length=20, choices=Report.Reason.choices)
    text = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    handled_by = models.ForeignKey(USER, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["message", "reporter"], name="one_report_per_message")]


class SuggestionDismissal(TimeStamped):
    """Someone a member closed in "People you may know"; they aren't suggested to that member again."""

    user = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")
    dismissed = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "dismissed"], name="one_dismissal_per_pair")]


class Call(TimeStamped):
    """A one-to-one voice or video call. The browsers talk directly (WebRTC); the server only passes the
    offer/answer between them and keeps the state. ICE candidates are bundled into the SDP (no trickle)."""

    RING_SECONDS = 45

    class State(models.TextChoices):
        RINGING = "ringing"
        ACTIVE = "active"
        ENDED = "ended"
        MISSED = "missed"
        DECLINED = "declined"

    caller = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")
    callee = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")
    video = models.BooleanField(default=False)
    state = models.CharField(max_length=10, choices=State.choices, default=State.RINGING, db_index=True)
    offer = models.TextField()
    answer = models.TextField(blank=True)
    answered_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    # Who is recording right now (on their own device); shown to everyone in the call.
    recording_by = models.ForeignKey(USER, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    # Last time each side's app checked in during the call; a side gone quiet ends it (app closed, phone died).
    caller_seen = models.DateTimeField(null=True, blank=True)
    callee_seen = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]


class GroupCall(TimeStamped):
    """A voice/video call inside an interest group. Everyone connects to everyone (mesh), so it's capped
    at MAX_PEOPLE. Newcomers send offers to the people already there; those people only answer."""

    MAX_PEOPLE = 6
    group = models.ForeignKey("community.Group", on_delete=models.CASCADE, related_name="calls")
    started_by = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")
    video = models.BooleanField(default=False)
    ended_at = models.DateTimeField(null=True, blank=True)
    recording_by = models.ForeignKey(USER, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")


class GroupCallMember(TimeStamped):
    call = models.ForeignKey(GroupCall, on_delete=models.CASCADE, related_name="members")
    user = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")
    left_at = models.DateTimeField(null=True, blank=True)
    last_seen = models.DateTimeField()


class CallSignal(TimeStamped):
    """An offer or answer from one person in a group call to another, picked up by polling."""

    call = models.ForeignKey(GroupCall, on_delete=models.CASCADE, related_name="signals")
    sender = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")
    recipient = models.ForeignKey(USER, on_delete=models.CASCADE, related_name="+")
    kind = models.CharField(max_length=6, choices=[("offer", "offer"), ("answer", "answer")])
    sdp = models.TextField()
    delivered = models.BooleanField(default=False)
