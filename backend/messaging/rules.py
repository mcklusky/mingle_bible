"""Messaging safeguards (07-Safety §5):
- messages only between connected people (both accepted);
- friends (limited accounts) can send connection requests only after attending an event; they can always accept;
- requests can be declined; blocking ends the connection and stops requests and messages both ways;
- a daily limit on new connection requests."""
from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from accounts.models import User
from notifications.models import Notification
from notifications.service import notify

from .models import Block, Connection, Conversation, Message

C = Connection.Status
CAN_MESSAGE = (User.Status.ACTIVE, User.Status.LIMITED)
REQUESTS_PER_DAY = 20
MAX_LENGTH = 2000


class MessagingError(Exception):
    status = 400


def blocked_between(a, b):
    return Block.objects.filter(Q(blocker=a, blocked=b) | Q(blocker=b, blocked=a)).exists()


def blocked_ids(user):
    """Everyone this user blocked or was blocked by: hidden from each other everywhere in messaging."""
    mine = Block.objects.filter(blocker=user).values_list("blocked_id", flat=True)
    theirs = Block.objects.filter(blocked=user).values_list("blocker_id", flat=True)
    return set(mine) | set(theirs)


def connection_between(a, b):
    return Connection.objects.filter(Q(requester=a, addressee=b) | Q(requester=b, addressee=a)).first()


def are_connected(a, b):
    c = connection_between(a, b)
    return bool(c and c.status == C.ACCEPTED) and not blocked_between(a, b)


def can_start_requests(user):
    if user.status not in CAN_MESSAGE:
        return False
    return user.status == User.Status.ACTIVE or user.check_ins.exists()


def request_connection(user, other):
    if other.pk == user.pk:
        raise MessagingError("You can't connect with yourself.")
    if not can_start_requests(user):
        raise MessagingError("You can send connection requests after you've attended an event.")
    if other.status not in CAN_MESSAGE or blocked_between(user, other):
        raise MessagingError("You can't connect with this person.")
    since = timezone.now() - timedelta(days=1)
    if Connection.objects.filter(requester=user, created_at__gte=since).count() >= REQUESTS_PER_DAY:
        raise MessagingError("You've sent a lot of requests today. Try again tomorrow.")
    with transaction.atomic():
        existing = connection_between(user, other)
        if existing:
            if existing.status == C.ACCEPTED:
                return existing
            if existing.status == C.PENDING and existing.addressee_id == user.pk:
                return accept(existing, user)  # they already asked us: asking back accepts
            if existing.status == C.DECLINED and existing.requester_id == user.pk:
                raise MessagingError("This person declined your request.")
            existing.delete()  # they declined us earlier and now we ask fresh, or a stale pending one we sent
        try:
            conn = Connection.objects.create(requester=user, addressee=other)
        except IntegrityError:
            return connection_between(user, other)
    notify([other], Notification.Type.CONNECTION, f"{user.display_name} wants to connect", "", "/messages?tab=requests")
    return conn


def accept(conn, user):
    if conn.addressee_id != user.pk or conn.status != C.PENDING:
        raise MessagingError("This request is not waiting for you.")
    if user.status not in CAN_MESSAGE:
        raise MessagingError("Your account can't connect right now.")
    conn.status = C.ACCEPTED
    conn.save(update_fields=["status", "updated_at"])
    notify([conn.requester], Notification.Type.CONNECTION, f"{user.display_name} accepted your request", "", f"/messages/{user.pk}")
    return conn


def decline(conn, user):
    if conn.addressee_id != user.pk or conn.status != C.PENDING:
        raise MessagingError("This request is not waiting for you.")
    conn.status = C.DECLINED
    conn.save(update_fields=["status", "updated_at"])


def block(user, other):
    if other.pk == user.pk:
        raise MessagingError("You can't block yourself.")
    with transaction.atomic():
        Block.objects.get_or_create(blocker=user, blocked=other)
        Connection.objects.filter(Q(requester=user, addressee=other) | Q(requester=other, addressee=user)).delete()


def conversation_for(a, b, create=False):
    x, y = sorted([a, b], key=lambda u: str(u.pk))
    if create:
        try:
            with transaction.atomic():
                return Conversation.objects.get_or_create(user_a=x, user_b=y)[0]
        except IntegrityError:
            pass
    return Conversation.objects.filter(user_a=x, user_b=y).first()


def preview(m):
    """What a message shows as a one-line preview."""
    return m.text[:140] or ("🎤 Voice note" if m.audio else "🎬 Video" if m.video_state else "📷 Photo")


def send(user, other, text, reply_to=None, image=None, audio=None, audio_seconds=None, video=None):
    text = (text or "").strip()
    if not text and not image and not audio and not video:
        raise MessagingError("Write a message or add a photo.")
    if len(text) > MAX_LENGTH:
        raise MessagingError(f"Messages can be up to {MAX_LENGTH} characters.")
    if user.status not in CAN_MESSAGE:
        raise MessagingError("Your account can't send messages right now.")
    if not are_connected(user, other):
        raise MessagingError("You can only message people you're connected with.")
    convo = conversation_for(user, other, create=True)
    if reply_to:
        try:
            reply_to = convo.messages.get(pk=reply_to)
        except (Message.DoesNotExist, ValueError, ValidationError):
            raise MessagingError("That message isn't in this chat.")
    msg = Message.objects.create(conversation=convo, sender=user, text=text, reply_to=reply_to or None, image=image,
                                 audio=audio, audio_seconds=audio_seconds,
                                 video_source=video, video_state="processing" if video else "")
    Conversation.objects.filter(pk=convo.pk).update(last_message_at=msg.created_at)
    link = f"/messages/{user.pk}"
    # One unread "new message" notice per conversation, not one per message.
    if not Notification.objects.filter(user=other, type=Notification.Type.MESSAGE, link=link, read_at__isnull=True).exists():
        notify([other], Notification.Type.MESSAGE, f"New message from {user.display_name}", preview(msg), link)
    return msg
