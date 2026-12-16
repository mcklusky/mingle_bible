"""Status updates: photo or short text, gone after 24 hours.

GET    /api/statuses/        everyone I can see, grouped by person (me first), oldest first within a person
POST   /api/statuses/        {text?, image?, background?}  same posting rules as the feed
DELETE /api/statuses/<id>/   my own
"""
from datetime import timedelta

from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import MODERATOR_ROLES, IsOnboarded, scoped_places
from common.images import ImageUploadField
from messaging.models import Connection
from messaging.rules import blocked_ids

from . import rules
from .models import ContentStatus, StatusUpdate
from .serializers import AuthorSerializer

BACKGROUNDS = ["#0a2463", "#ff6a00", "#1f7a5c", "#6b3fa0", "#b04a00", "#16348a"]


def _connection_ids(user):
    rows = Connection.objects.filter(Q(requester=user) | Q(addressee=user), status=Connection.Status.ACCEPTED)
    return {b if a == user.id else a for a, b in rows.values_list("requester_id", "addressee_id")}


def visible_statuses(user):
    """Live statuses from my gathering place and my connections (and my own pending ones), minus blocks."""
    seen_by_me = Q(author=user) | Q(author_id__in=_connection_ids(user))
    if user.home_gathering_place_id:
        seen_by_me |= Q(gathering_place_id=user.home_gathering_place_id)
    shown = Q(status=ContentStatus.VISIBLE) | Q(author=user, status=ContentStatus.PENDING_REVIEW)
    return (StatusUpdate.objects.filter(seen_by_me & shown, expires_at__gt=timezone.now())
            .exclude(author_id__in=blocked_ids(user)).select_related("author"))


def moderated_statuses(user):
    return StatusUpdate.objects.filter(gathering_place__in=scoped_places(user, MODERATOR_ROLES)["gathering_place"])


class StatusSerializer(serializers.ModelSerializer):
    author = AuthorSerializer(read_only=True)
    image = serializers.ImageField(source="file", read_only=True)
    upload_image = ImageUploadField(max_px=1280, required=False, write_only=True)
    background = serializers.ChoiceField(choices=BACKGROUNDS, required=False)

    class Meta:
        model = StatusUpdate
        fields = ["id", "author", "text", "image", "upload_image", "background", "status", "created_at", "expires_at"]
        read_only_fields = ["status", "expires_at"]

    def validate(self, data):
        if not data.get("text", "").strip() and not data.get("upload_image"):
            raise serializers.ValidationError("Add a photo or some words.")
        return data


class StatusList(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def get(self, request):
        people = {}
        for s in visible_statuses(request.user):
            people.setdefault(s.author_id, []).append(s)
        order = sorted(people, key=lambda a: (a != request.user.id, -max(s.created_at.timestamp() for s in people[a])))
        return Response([
            {"author": AuthorSerializer(people[a][0].author).data, "items": StatusSerializer(people[a], many=True).data}
            for a in order
        ])

    def post(self, request):
        from .views import require_interaction

        require_interaction(request.user)
        s = StatusSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        item = StatusUpdate.objects.create(
            author=request.user, gathering_place_id=request.user.home_gathering_place_id,
            text=d.get("text", "").strip(), file=d.get("upload_image"), background=d.get("background", BACKGROUNDS[0]),
            expires_at=timezone.now() + timedelta(hours=StatusUpdate.LIFETIME_HOURS),
            status=rules.initial_post_status(request.user),
        )
        return Response(StatusSerializer(item).data, status=status.HTTP_201_CREATED)


class StatusDetail(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def delete(self, request, pk):
        item = get_object_or_404(StatusUpdate, pk=pk, author=request.user)
        item.status = ContentStatus.DELETED
        item.save(update_fields=["status", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)
