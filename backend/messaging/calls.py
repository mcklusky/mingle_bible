"""Voice and video calls between connected people (WebRTC, signalled over plain HTTP polling)."""
import base64
import hashlib
import hmac
import time

from django.conf import settings
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from notifications.models import Notification
from notifications.service import push_now

from . import rules
from .models import Call, Connection, Conversation, GroupCall, Message
from .views import PERMS, fail, other_user, person

S = Call.State
LIVE = (S.RINGING, S.ACTIVE)
MAX_SDP = 20_000


QUIET_SECONDS = 30


def expire_ringing():
    """Calls nobody answered within RING_SECONDS become missed, and live calls where one side's app stopped
    checking in for QUIET_SECONDS end (checked lazily on every poll)."""
    now = timezone.now()
    cutoff = now - timezone.timedelta(seconds=Call.RING_SECONDS)
    for c in Call.objects.filter(state=S.RINGING, created_at__lt=cutoff).select_related("caller"):
        finish(c, S.MISSED)
    quiet = now - timezone.timedelta(seconds=QUIET_SECONDS)
    for c in Call.objects.filter(state=S.ACTIVE).filter(
            Q(caller_seen__lt=quiet) | Q(callee_seen__lt=quiet) | Q(caller_seen=None) | Q(callee_seen=None)):  # None: from before check-ins
        finish(c, S.ENDED)


def finish(c, state):
    c.state, c.ended_at = state, timezone.now()
    c.save(update_fields=["state", "ended_at", "updated_at"])
    if state == S.MISSED:
        kind = "video" if c.video else "voice"
        title, link = f"Missed {kind} call from {c.caller.display_name}", f"/messages/{c.caller_id}"
        # Same tag as the ringing push, so the phone swaps "is calling" for "missed call".
        sent = push_now(c.callee, {"title": title, "body": "", "link": link, "tag": f"call-{c.pk}"}, ttl=24 * 3600)
        Notification.objects.create(user=c.callee, type=Notification.Type.MESSAGE, title=title[:120], link=link,
                                    sent_push=sent, delivered_at=timezone.now())


def ring(c):
    """Ring the callee's phone even when the app is closed (web push)."""
    kind = "video" if c.video else "voice"
    push_now(c.callee, {"title": f"{c.caller.display_name} is calling", "body": f"Incoming {kind} call · tap to answer",
                        "link": f"/messages/{c.caller_id}", "tag": f"call-{c.pk}", "call": True}, ttl=Call.RING_SECONDS)


def call_json(c, me, request):
    other = c.callee if c.caller_id == me.pk else c.caller
    return {"id": str(c.pk), "video": c.video, "state": c.state, "outgoing": c.caller_id == me.pk,
            "user": person(other, request), "offer": c.offer if c.callee_id == me.pk else None,
            "answer": c.answer if c.caller_id == me.pk else None, "answered_at": c.answered_at,
            "recording_by": person(c.recording_by, request) if c.recording_by_id else None}


def ice_servers(user):
    """STUN, plus our own TURN relay (coturn, shared-secret REST credentials valid for 6 hours) when configured."""
    servers = [{"urls": "stun:stun.l.google.com:19302"}]
    if settings.TURN_SECRET and settings.TURN_HOST:
        username = f"{int(time.time()) + 6 * 3600}:{user.pk}"
        credential = base64.b64encode(hmac.new(settings.TURN_SECRET.encode(), username.encode(), hashlib.sha1).digest()).decode()
        # shortcut: plain TURN on 3478 (UDP+TCP); add TURNS on 443 if networks that block it turn up.
        servers.append({"urls": [f"turn:{settings.TURN_HOST}:3478?transport=udp", f"turn:{settings.TURN_HOST}:3478?transport=tcp"],
                        "username": username, "credential": credential})
    return servers


def sdp(request, key):
    value = request.data.get(key)
    if not isinstance(value, str) or not value.startswith("v=0") or len(value) > MAX_SDP:
        return None
    return value


class StartCall(APIView):
    """POST /api/calls/ {user, video, offer}: ring someone I'm connected with."""

    permission_classes = PERMS

    def post(self, request):
        other = other_user(request.user, request.data.get("user"))
        if other is None:
            return fail("That's you.")
        if request.user.status not in rules.CAN_MESSAGE:
            return fail("Your account can't make calls right now.")
        if not rules.are_connected(request.user, other):
            return fail("You can only call people you're connected with.")
        offer = sdp(request, "offer")
        if not offer:
            return fail("The call couldn't start. Try again.")
        expire_ringing()
        if Call.objects.filter(state__in=LIVE).filter(Q(caller=other) | Q(callee=other)).exists():
            return fail(f"{other.display_name} is on another call.")
        Call.objects.filter(state__in=LIVE).filter(Q(caller=request.user) | Q(callee=request.user)).update(
            state=S.ENDED, ended_at=timezone.now())
        c = Call.objects.create(caller=request.user, callee=other, video=bool(request.data.get("video")), offer=offer)
        ring(c)
        return Response(call_json(c, request.user, request), status=status.HTTP_201_CREATED)


class IceServers(APIView):
    permission_classes = PERMS

    def get(self, request):
        return Response({"ice_servers": ice_servers(request.user)})


class IncomingCall(APIView):
    """GET /api/calls/incoming/: the call ringing for me right now, if any (polled while the app is open),
    and a group call that just started in one of my groups and I haven't joined (rings in the app too).
    latest_message: my newest unread message's id, so the app can play the message tone when a new one lands.
    latest_notification: the same for notifications (not message ones: those already have the message tone).
    latest_request: the newest connection request waiting for me.
    latest_reel_activity: the newest like or comment someone else left on my reels.
    latest_status_comment: the newest comment someone else left on my status.
    latest_post_activity: the newest like (reaction) or comment someone else left on my posts."""

    permission_classes = PERMS

    def get(self, request):
        from community.rules import my_groups

        expire_ringing()
        blocked = rules.blocked_ids(request.user)
        c = (Call.objects.filter(callee=request.user, state=S.RINGING).exclude(caller_id__in=blocked)
             .select_related("caller").first())
        g = None
        if request.user.status in ("active", "limited"):
            g = (GroupCall.objects.filter(group__in=my_groups(request.user), ended_at=None,
                                          created_at__gte=timezone.now() - timezone.timedelta(seconds=Call.RING_SECONDS))
                 .exclude(started_by=request.user).exclude(started_by_id__in=blocked).exclude(members__user=request.user)
                 .select_related("group", "started_by").order_by("-created_at").first())
        mine = Conversation.objects.filter(Q(user_a=request.user) | Q(user_b=request.user)).values("id")
        latest = (Message.objects.filter(conversation__in=mine, read_at=None).exclude(sender=request.user)
                  .order_by("-created_at").values_list("id", flat=True).first())
        note = (Notification.objects.filter(user=request.user, read_at=None).exclude(type=Notification.Type.MESSAGE)
                .order_by("-created_at").values_list("id", flat=True).first())
        req = (Connection.objects.filter(addressee=request.user, status=Connection.Status.PENDING)
               .order_by("-created_at").values_list("id", flat=True).first())
        return Response({
            "latest_reel_activity": latest_reel_activity(request.user),
            "latest_status_comment": latest_status_comment(request.user),
            "latest_post_activity": latest_post_activity(request.user),
            "latest_request": str(req) if req else None,
            "latest_message": str(latest) if latest else None,
            "latest_notification": str(note) if note else None,
            "call": call_json(c, request.user, request) if c else None,
            "group_call": {"id": str(g.pk), "video": g.video, "group": {"id": str(g.group_id), "name": g.group.name},
                           "started_by": person(g.started_by, request)} if g else None,
        })


def latest_reel_activity(user):
    from community.models import ContentStatus, ReelComment, ReelLike

    like = ReelLike.objects.filter(reel__author=user).exclude(user=user).order_by("-created_at").first()
    comment = (ReelComment.objects.filter(reel__author=user, status=ContentStatus.VISIBLE).exclude(author=user)
               .order_by("-created_at").first())
    newest = max((x for x in (like, comment) if x), key=lambda x: x.created_at, default=None)
    return f"{type(newest).__name__}:{newest.pk}" if newest else None


def latest_post_activity(user):
    from community.models import Comment, ContentStatus, Reaction

    like = Reaction.objects.filter(post__author=user).exclude(user=user).order_by("-created_at").first()
    comment = (Comment.objects.filter(post__author=user, status=ContentStatus.VISIBLE).exclude(author=user)
               .order_by("-created_at").first())
    newest = max((x for x in (like, comment) if x), key=lambda x: x.created_at, default=None)
    return f"{type(newest).__name__}:{newest.pk}" if newest else None


def latest_status_comment(user):
    from community.models import ContentStatus, StatusComment

    c = (StatusComment.objects.filter(status_update__author=user, status=ContentStatus.VISIBLE).exclude(author=user)
         .order_by("-created_at").values_list("id", flat=True).first())
    return str(c) if c else None


def my_call(request, pk):
    return get_object_or_404(Call.objects.filter(Q(caller=request.user) | Q(callee=request.user)).select_related("caller", "callee"), pk=pk)


class CallDetail(APIView):
    """GET /api/calls/<id>/: state (and the answer, for the caller)."""

    permission_classes = PERMS

    def get(self, request, pk):
        c = my_call(request, pk)
        Call.objects.filter(pk=c.pk).update(**{"caller_seen" if c.caller_id == request.user.pk else "callee_seen": timezone.now()})
        expire_ringing()
        c.refresh_from_db()
        return Response(call_json(c, request.user, request))


class AnswerCall(APIView):
    permission_classes = PERMS

    def post(self, request, pk):
        c = my_call(request, pk)
        if c.callee_id != request.user.pk:
            return fail("Only the person being called can answer.")
        answer = sdp(request, "answer")
        if not answer:
            return fail("The call couldn't connect. Try again.")
        expire_ringing()
        c.refresh_from_db()
        if c.state != S.RINGING:
            return fail("This call has ended.")
        c.state, c.answer, c.answered_at = S.ACTIVE, answer, timezone.now()
        c.caller_seen = c.callee_seen = c.answered_at
        c.save(update_fields=["state", "answer", "answered_at", "caller_seen", "callee_seen", "updated_at"])
        return Response(call_json(c, request.user, request))


class CallRecording(APIView):
    """POST /api/calls/<id>/recording/ {on}: tell the other person I started/stopped recording on my device."""

    permission_classes = PERMS

    def post(self, request, pk):
        c = my_call(request, pk)
        if c.state != S.ACTIVE:
            return fail("You can record once the call has connected.")
        on = bool(request.data.get("on"))
        if on and c.recording_by_id and c.recording_by_id != request.user.pk:
            return fail("The other person is already recording.")
        if on or c.recording_by_id == request.user.pk:
            c.recording_by = request.user if on else None
            c.save(update_fields=["recording_by", "updated_at"])
        return Response(call_json(c, request.user, request))


class EndCall(APIView):
    """POST /api/calls/<id>/end/: hang up, decline (callee while ringing) or cancel (caller while ringing)."""

    permission_classes = PERMS

    def post(self, request, pk):
        c = my_call(request, pk)
        if c.state == S.RINGING:
            finish(c, S.DECLINED if c.callee_id == request.user.pk else S.MISSED)
        elif c.state == S.ACTIVE:
            finish(c, S.ENDED)
        return Response(call_json(c, request.user, request))
