"""Group voice/video calls in interest groups (WebRTC mesh, signalled by polling like 1:1 calls)."""
from datetime import timedelta

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from community.rules import my_groups
from community.views import require_interaction
from notifications.models import Notification
from notifications.service import notify, push_in_background

from .calls import MAX_SDP
from .models import CallSignal, GroupCall, GroupCallMember
from .views import PERMS, fail, person

GONE_AFTER = timedelta(seconds=25)  # no poll for this long = dropped out of the call


def here(call, end_if_empty=True):
    """People in the call now (and drop anyone whose phone stopped polling). Ends the call when empty."""
    now = timezone.now()
    call.members.filter(left_at=None, last_seen__lt=now - GONE_AFTER).update(left_at=now)
    members = list(call.members.filter(left_at=None).select_related("user").order_by("created_at"))
    if call.recording_by_id and all(m.user_id != call.recording_by_id for m in members):
        call.recording_by = None  # the person recording left
        call.save(update_fields=["recording_by", "updated_at"])
    if end_if_empty and not members and not call.ended_at:
        call.ended_at = now
        # Conditional update: only the request that actually ends it sends the "ended" alert.
        if GroupCall.objects.filter(pk=call.pk, ended_at=None).update(ended_at=now, updated_at=now):
            ended_alert(call)
    return members


def ended_alert(call):
    """Members who never joined get a missed-call notification; on their phone it quietly replaces "started a call"."""
    group, kind = call.group, "video" if call.video else "voice"
    joined = call.members.values("user")
    people = group.members.filter(status__in=("active", "limited")).exclude(pk__in=joined)
    title, body, link = f"Missed {kind} call in {group.name}", f"Started by {call.started_by.display_name}.", f"/groups/{group.pk}"
    notify(people, Notification.Type.ANNOUNCEMENT, title, body, link, delivered_at=timezone.now())
    push_in_background(people, {"title": title, "body": body, "link": link, "tag": f"gcall-{call.pk}", "quiet": True},
                       ttl=24 * 3600)


def live_call(group):
    call = GroupCall.objects.filter(group=group, ended_at=None).order_by("-created_at").first()
    if call and not here(call):
        return None
    return call


def call_json(call, me, request):
    people = [m.user for m in here(call)]
    return {"id": str(call.pk), "video": call.video, "people": [person(u, request) for u in people],
            "joined": any(u.pk == me.pk for u in people), "full": len(people) >= GroupCall.MAX_PEOPLE}


class GroupCallView(APIView):
    """GET /api/groups/<id>/call/: the call going on in this group, if any.
    POST {video}: start one, or join the one going on. Returns who is already there (to send offers to)."""

    permission_classes = PERMS

    def get(self, request, pk):
        group = get_object_or_404(my_groups(request.user), pk=pk)
        call = live_call(group)
        return Response({"call": call_json(call, request.user, request) if call else None})

    def post(self, request, pk):
        group = get_object_or_404(my_groups(request.user), pk=pk)
        require_interaction(request.user)
        now = timezone.now()
        with transaction.atomic():
            call = live_call(group)
            started = call is None
            if started:
                call = GroupCall.objects.create(group=group, started_by=request.user, video=bool(request.data.get("video")))
            others = [m for m in here(call, end_if_empty=False) if m.user_id != request.user.pk]
            if len(others) >= GroupCall.MAX_PEOPLE:
                return fail(f"This call is full ({GroupCall.MAX_PEOPLE} people).")
            call.members.filter(user=request.user, left_at=None).update(left_at=now)
            GroupCallMember.objects.create(call=call, user=request.user, last_seen=now)
            call.signals.filter(recipient=request.user).delete()
        if started:
            kind = "video" if call.video else "voice"
            members = group.members.exclude(pk=request.user.pk).filter(status__in=("active", "limited"))
            title, link = f"{request.user.display_name} started a {kind} call in {group.name}", f"/groups/{group.pk}"
            notify(members, Notification.Type.ANNOUNCEMENT, title, "Tap to join.", link, delivered_at=now)
            push_in_background(members, {"title": title, "body": "Tap to join.", "link": link, "tag": f"gcall-{call.pk}",
                                         "ring": True}, ttl=120)
        data = call_json(call, request.user, request)
        data["others"] = [person(m.user, request) for m in others]
        return Response(data, status=status.HTTP_201_CREATED if started else status.HTTP_200_OK)


def my_seat(request, pk):
    call = get_object_or_404(GroupCall, pk=pk, ended_at=None, group__in=my_groups(request.user))
    seat = call.members.filter(user=request.user, left_at=None).first()
    return call, seat


class GroupCallPoll(APIView):
    """GET /api/group-calls/<id>/poll/: I'm still here; who else is, and any offers/answers for me."""

    permission_classes = PERMS

    def get(self, request, pk):
        call, seat = my_seat(request, pk)
        if not seat:
            return Response({"ended": True, "people": [], "signals": []})
        GroupCallMember.objects.filter(pk=seat.pk).update(last_seen=timezone.now())
        with transaction.atomic():
            signals = list(call.signals.select_for_update().filter(recipient=request.user, delivered=False).order_by("created_at"))
            CallSignal.objects.filter(pk__in=[s.pk for s in signals]).update(delivered=True)
        people = [person(m.user, request) for m in here(call)]
        rec = next((p for p in people if call.recording_by_id and p["id"] == str(call.recording_by_id)), None)
        return Response({"ended": False, "people": people, "recording_by": rec,
                         "signals": [{"from": str(s.sender_id), "kind": s.kind, "sdp": s.sdp} for s in signals]})


class GroupCallSignal(APIView):
    """POST /api/group-calls/<id>/signal/ {to, kind, sdp}: send an offer or answer to someone in the call."""

    permission_classes = PERMS

    def post(self, request, pk):
        call, seat = my_seat(request, pk)
        kind, sdp, to = request.data.get("kind"), request.data.get("sdp"), request.data.get("to")
        if not seat or kind not in ("offer", "answer") or not isinstance(sdp, str) or not sdp.startswith("v=0") or len(sdp) > MAX_SDP:
            return fail("The call couldn't connect. Try again.")
        target = call.members.filter(user_id=to, left_at=None).first() if to else None
        if not target:
            return fail("They've left the call.")
        CallSignal.objects.create(call=call, sender=request.user, recipient_id=target.user_id, kind=kind, sdp=sdp)
        return Response(status=status.HTTP_201_CREATED)


class GroupCallRecording(APIView):
    """POST /api/group-calls/<id>/recording/ {on}: tell everyone I started/stopped recording on my device."""

    permission_classes = PERMS

    def post(self, request, pk):
        call, seat = my_seat(request, pk)
        if not seat:
            return fail("You're not in this call.")
        on = bool(request.data.get("on"))
        if on and call.recording_by_id and call.recording_by_id != request.user.pk:
            return fail("Someone else is already recording.")
        if on or call.recording_by_id == request.user.pk:
            call.recording_by = request.user if on else None
            call.save(update_fields=["recording_by", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class LeaveGroupCall(APIView):
    permission_classes = PERMS

    def post(self, request, pk):
        call, seat = my_seat(request, pk)
        if seat:
            GroupCallMember.objects.filter(pk=seat.pk).update(left_at=timezone.now())
            here(call)
        return Response(status=status.HTTP_204_NO_CONTENT)
