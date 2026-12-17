import os

from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import MODERATOR_ROLES, IsOnboarded, scoped_places
from common.images import ImageUploadField
from community import rules as community_rules
from community.models import ContentStatus, Reaction
from community.reels import VIDEO_TYPES
from moderation.models import Report, audit

from . import rules
from .models import Block, Connection, Conversation, Message, MessageReaction, MessageReport

PERMS = [IsAuthenticated, IsOnboarded]
C = Connection.Status


def person(u, request):
    photo = request.build_absolute_uri(u.photo.url) if u.photo else None
    return {"id": str(u.pk), "display_name": u.display_name, "photo": photo}


def fail(e):
    return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)


def other_user(user, user_id):
    """A reachable person who hasn't blocked (or been blocked by) the caller; 404 otherwise."""
    if str(user_id) == str(user.pk):
        return None
    return get_object_or_404(
        User.objects.filter(status__in=rules.CAN_MESSAGE).exclude(pk__in=rules.blocked_ids(user)), pk=user_id
    )


class People(APIView):
    """GET /api/people/?q= people at my gathering place (or anywhere with q), with my connection state."""

    permission_classes = PERMS

    def get(self, request):
        me, q = request.user, request.query_params.get("q", "").strip()
        qs = User.objects.filter(status__in=rules.CAN_MESSAGE).exclude(pk=me.pk).exclude(pk__in=rules.blocked_ids(me))
        if q:
            if len(q) < 2:
                return Response([])
            qs = qs.filter(Q(display_name__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q))
        else:
            qs = qs.filter(home_gathering_place_id=me.home_gathering_place_id)
        people = list(qs.order_by("display_name")[:30])
        conns = Connection.objects.filter(Q(requester=me, addressee__in=people) | Q(addressee=me, requester__in=people))
        state = {}
        for c in conns:
            other = c.addressee_id if c.requester_id == me.pk else c.requester_id
            if c.status == C.ACCEPTED:
                state[other] = "connected"
            elif c.status == C.PENDING:
                state[other] = "requested" if c.requester_id == me.pk else "incoming"
        return Response([{**person(u, request), "connection": state.get(u.pk)} for u in people])


class PersonProfile(APIView):
    """A safe member preview plus only posts the viewer is already allowed to read."""

    permission_classes = PERMS

    def get(self, request, user_id):
        other = request.user if str(request.user.pk) == str(user_id) else other_user(request.user, user_id)
        if other is None:
            return Response({"detail": "This profile isn't available."}, status=status.HTTP_404_NOT_FOUND)
        connection = rules.connection_between(request.user, other) if other.pk != request.user.pk else None
        state = None
        if connection:
            if connection.status == C.ACCEPTED:
                state = "connected"
            elif connection.status == C.PENDING:
                state = "requested" if connection.requester_id == request.user.pk else "incoming"
            elif connection.requester_id == request.user.pk:
                state = "declined"

        recent_posts = community_rules.visible_posts(request.user).filter(
            author=other, status=ContentStatus.VISIBLE,
        ).order_by("-created_at")[:10]
        return Response({
            **person(other, request),
            "bio": other.bio,
            "connection": state,
            "can_request": other.pk != request.user.pk and rules.can_start_requests(request.user) and state is None,
            "recent_posts": [
                {"id": str(post.pk), "title": post.title, "text": post.text, "created_at": post.created_at}
                for post in recent_posts
            ],
        })


class Connections(APIView):
    """GET /api/connections/ {connected, incoming, outgoing} · POST {user_id} send a request"""

    permission_classes = PERMS

    def get(self, request):
        me, hidden = request.user, rules.blocked_ids(request.user)
        rows = Connection.objects.filter(Q(requester=me) | Q(addressee=me)).exclude(status=C.DECLINED).select_related("requester", "addressee")
        out = {"connected": [], "incoming": [], "outgoing": [], "can_request": rules.can_start_requests(me)}
        for c in rows:
            other = c.addressee if c.requester_id == me.pk else c.requester
            if other.pk in hidden or other.status not in rules.CAN_MESSAGE:
                continue
            key = "connected" if c.status == C.ACCEPTED else "outgoing" if c.requester_id == me.pk else "incoming"
            out[key].append({"id": str(c.pk), "user": person(other, request), "since": c.updated_at})
        return Response(out)

    def post(self, request):
        other = other_user(request.user, request.data.get("user_id"))
        if other is None:
            return fail("You can't connect with yourself.")
        try:
            c = rules.request_connection(request.user, other)
        except rules.MessagingError as e:
            return fail(e)
        return Response({"id": str(c.pk), "status": c.status}, status=status.HTTP_201_CREATED)


class ConnectionDetail(APIView):
    """POST /api/connections/<id>/ {action: accept|decline} · DELETE: remove a connection or cancel my request"""

    permission_classes = PERMS

    def get_conn(self, request, pk):
        return get_object_or_404(Connection.objects.filter(Q(requester=request.user) | Q(addressee=request.user)), pk=pk)

    def post(self, request, pk):
        conn = self.get_conn(request, pk)
        act = request.data.get("action")
        try:
            if act == "accept":
                rules.accept(conn, request.user)
            elif act == "decline":
                rules.decline(conn, request.user)
            else:
                return fail("Use accept or decline.")
        except rules.MessagingError as e:
            return fail(e)
        return Response({"id": str(conn.pk), "status": conn.status})

    def delete(self, request, pk):
        self.get_conn(request, pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class Blocks(APIView):
    """GET /api/blocks/ people I blocked · POST {user_id} block · DELETE /api/blocks/<user_id>/ unblock"""

    permission_classes = PERMS

    def get(self, request):
        rows = Block.objects.filter(blocker=request.user).select_related("blocked")
        return Response([person(b.blocked, request) for b in rows])

    def post(self, request):
        other = get_object_or_404(User, pk=request.data.get("user_id"))
        try:
            rules.block(request.user, other)
        except rules.MessagingError as e:
            return fail(e)
        return Response(status=status.HTTP_201_CREATED)

    def delete(self, request, user_id):
        Block.objects.filter(blocker=request.user, blocked_id=user_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


VIDEO_MAX_BYTES = 50 * 1024 * 1024
VOICE_MAX_BYTES = 3 * 1024 * 1024
VOICE_MAX_SECONDS = 120


def voice_note(f, seconds):
    """Check an uploaded voice note by its first bytes (not its claimed type) and name it by format."""
    if not hasattr(f, "read"):
        raise ValueError("That voice note didn't upload. Try again.")
    if f.size > VOICE_MAX_BYTES:
        raise ValueError("Voice notes can be up to 2 minutes.")
    head = f.read(12)
    f.seek(0)
    if head[:4] == b"\x1a\x45\xdf\xa3":
        ext = ".webm"
    elif head[:4] == b"OggS":
        ext = ".ogg"
    elif head[4:8] == b"ftyp":
        ext = ".m4a"
    else:
        raise ValueError("That isn't a voice recording.")
    f.name = "voice" + ext
    try:
        seconds = max(1, min(VOICE_MAX_SECONDS, round(float(seconds))))
    except (TypeError, ValueError):
        seconds = None
    return f, seconds


def message_json(m, me, request):
    r = m.reply_to
    quote = r and {"id": str(r.pk), "mine": r.sender_id == me.pk, "text": "" if r.hidden else rules.preview(r), "hidden": r.hidden}
    return {"reply_to": quote, "id": str(m.pk), "mine": m.sender_id == me.pk, "text": "" if m.hidden else m.text, "hidden": m.hidden,
            "image": request.build_absolute_uri(m.image.url) if m.image and not m.hidden else None,
            "audio": request.build_absolute_uri(m.audio.url) if m.audio and not m.hidden else None, "audio_seconds": m.audio_seconds,
            "video_state": "" if m.hidden else m.video_state, "video_seconds": m.video_seconds,
            "video": request.build_absolute_uri(m.video.url) if m.video and not m.hidden else None,
            "video_poster": request.build_absolute_uri(m.video_poster.url) if m.video_poster and not m.hidden else None,
            "created_at": m.created_at, "read": m.read_at is not None,
            "reactions": [] if m.hidden else [{"type": x.type, "mine": x.user_id == me.pk} for x in m.reactions.all()]}


class ConversationList(APIView):
    """GET /api/conversations/ my conversations, newest first, with the last message and unread count."""

    permission_classes = PERMS

    def get(self, request):
        me, hidden = request.user, rules.blocked_ids(request.user)
        convos = (
            Conversation.objects.filter(Q(user_a=me) | Q(user_b=me), last_message_at__isnull=False)
            .select_related("user_a", "user_b")
            .annotate(unread=Count("messages", filter=Q(messages__read_at__isnull=True) & ~Q(messages__sender=me)))
            .order_by("-last_message_at")[:50]
        )
        out = []
        for c in convos:
            other = c.other(me)
            if other.pk in hidden or other.status == User.Status.DELETED:
                continue
            last = c.messages.order_by("-created_at").first()
            out.append({"user": person(other, request), "last": message_json(last, me, request) if last else None, "unread": c.unread,
                        "connected": rules.are_connected(me, other)})
        return Response(out)


class Thread(APIView):
    """GET /api/conversations/<user_id>/?before=<iso> messages with one person (marks theirs read) · POST {text}"""

    permission_classes = PERMS
    PAGE = 50

    def get(self, request, user_id):
        me = request.user
        other = other_user(me, user_id)
        if other is None:
            return fail("That's you.")
        convo = rules.conversation_for(me, other)
        msgs = []
        if convo:
            qs = convo.messages.select_related("reply_to").prefetch_related("reactions")
            if request.query_params.get("before"):
                qs = qs.filter(created_at__lt=request.query_params["before"])
            msgs = list(qs.order_by("-created_at")[: self.PAGE])[::-1]
            convo.messages.filter(read_at__isnull=True).exclude(sender=me).update(read_at=timezone.now())
        return Response({"user": person(other, request), "connected": rules.are_connected(me, other),
                         "messages": [message_json(m, me, request) for m in msgs], "more": len(msgs) == self.PAGE})

    def post(self, request, user_id):
        other = other_user(request.user, user_id)
        if other is None:
            return fail("That's you.")
        image = request.data.get("image")
        if image:
            try:
                image = ImageUploadField(max_px=1280).run_validation(image)
            except serializers.ValidationError as e:
                return fail(e.detail[0])
        audio, seconds = request.data.get("audio"), None
        if audio:
            try:
                audio, seconds = voice_note(audio, request.data.get("audio_seconds"))
            except ValueError as e:
                return fail(e)
        video = request.data.get("video")
        if video:
            if not hasattr(video, "size") or os.path.splitext(video.name)[1].lower() not in VIDEO_TYPES \
                    or not (video.content_type or "").startswith("video/"):
                return fail("Choose a video file.")
            if video.size > VIDEO_MAX_BYTES:
                return fail("That video is too big. Keep it under 50 MB (up to 1 minute).")
        try:
            m = rules.send(request.user, other, request.data.get("text"), request.data.get("reply_to"), image, audio, seconds, video)
        except rules.MessagingError as e:
            return fail(e)
        return Response(message_json(m, request.user, request), status=status.HTTP_201_CREATED)


class ReactToMessage(APIView):
    """PUT {type} / DELETE /api/messages/<id>/reaction/ — either person in the chat can react once to any message."""

    permission_classes = PERMS

    def _message(self, request, pk):
        me = request.user
        msg = get_object_or_404(Message.objects.filter(Q(conversation__user_a=me) | Q(conversation__user_b=me), hidden=False)
                                .select_related("conversation"), pk=pk)
        if msg.conversation.other(me).pk in rules.blocked_ids(me):
            raise Http404
        return msg

    def put(self, request, pk):
        msg = self._message(request, pk)
        kind = request.data.get("type")
        if kind not in Reaction.Type.values:
            return fail("Pick a reaction.")
        MessageReaction.objects.update_or_create(message=msg, user=request.user, defaults={"type": kind})
        return Response(message_json(msg, request.user, request))

    def delete(self, request, pk):
        msg = self._message(request, pk)
        MessageReaction.objects.filter(message=msg, user=request.user).delete()
        return Response(message_json(msg, request.user, request))


class ReportMessageSerializer(serializers.Serializer):
    reason = serializers.ChoiceField(choices=Report.Reason.choices)
    text = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class ReportMessage(APIView):
    """POST /api/messages/<id>/report/ {reason, text} — only the person who received it can report it."""

    permission_classes = PERMS

    def post(self, request, pk):
        me = request.user
        msg = get_object_or_404(Message.objects.filter(Q(conversation__user_a=me) | Q(conversation__user_b=me)).exclude(sender=me), pk=pk)
        s = ReportMessageSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                MessageReport.objects.create(message=msg, reporter=me, **s.validated_data)
        except IntegrityError:
            pass  # already reported
        return Response(status=status.HTTP_201_CREATED)


def moderated_message_reports(user):
    """Reports about senders whose ward or gathering place the moderator covers."""
    places = scoped_places(user, MODERATOR_ROLES)
    return MessageReport.objects.filter(
        Q(message__sender__home_gathering_place__in=places["gathering_place"]) | Q(message__sender__ward__in=places["ward"])
    ).distinct()


class MessageReportQueue(APIView):
    """GET /api/moderation/messages/ open message reports in my scope · POST /api/moderation/messages/<id>/ {action: hide|dismiss}"""

    permission_classes = PERMS

    def get(self, request):
        qs = moderated_message_reports(request.user).filter(status=MessageReport.Status.OPEN).select_related("message__sender", "reporter")
        return Response([{
            "id": str(r.pk), "reason": r.reason, "text": r.text, "created_at": r.created_at,
            "message": {"id": str(r.message_id), "text": r.message.text,
                        "image": request.build_absolute_uri(r.message.image.url) if r.message.image else None,
                        "audio": request.build_absolute_uri(r.message.audio.url) if r.message.audio else None,
                        "video": request.build_absolute_uri(r.message.video.url) if r.message.video else None, "hidden": r.message.hidden, "created_at": r.message.created_at},
            "sender": person(r.message.sender, request),
        } for r in qs.order_by("created_at")])

    def post(self, request, pk):
        report = get_object_or_404(moderated_message_reports(request.user), pk=pk)
        act = request.data.get("action")
        if act not in ("hide", "dismiss"):
            return fail("Use hide or dismiss.")
        with transaction.atomic():
            if act == "hide":
                Message.objects.filter(pk=report.message_id).update(hidden=True)
            MessageReport.objects.filter(message=report.message, status=MessageReport.Status.OPEN).update(
                status=MessageReport.Status.ACTIONED if act == "hide" else MessageReport.Status.DISMISSED, handled_by=request.user
            )
            audit(request, f"message_{act}", report.message, reason=report.reason)
        return Response({"status": act})
