"""Status updates: photo or short text, gone after 24 hours.

GET    /api/statuses/        everyone I can see, grouped by person (me first), oldest first within a person
POST   /api/statuses/        {text?, image?, background?}  same posting rules as the feed
DELETE /api/statuses/<id>/   my own
GET    /api/statuses/<id>/comments/        oldest first, flat (replies carry `parent`); POST {text, parent?}
DELETE /api/statuses/comments/<id>/        my own;  PUT/DELETE .../like/
"""
from datetime import timedelta

from django.db.models import Count, Exists, OuterRef, Q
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
from notifications import triggers

from .models import ContentStatus, StatusComment, StatusCommentLike, StatusUpdate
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
    visible_comments = Q(comments__status=ContentStatus.VISIBLE) & (Q(comments__parent=None) | Q(comments__parent__status=ContentStatus.VISIBLE))
    return (StatusUpdate.objects.filter(seen_by_me & shown, expires_at__gt=timezone.now())
            .exclude(author_id__in=blocked_ids(user)).select_related("author")
            .annotate(comment_count=Count("comments", filter=visible_comments, distinct=True)))


def moderated_statuses(user):
    return StatusUpdate.objects.filter(gathering_place__in=scoped_places(user, MODERATOR_ROLES)["gathering_place"])


def visible_status_comments(user):
    return (StatusComment.objects.filter(status=ContentStatus.VISIBLE, status_update__in=visible_statuses(user).values("id"))
            .exclude(author_id__in=blocked_ids(user)))


def moderated_status_comments(user):
    return StatusComment.objects.filter(status_update__in=moderated_statuses(user).values("id"))


class StatusSerializer(serializers.ModelSerializer):
    author = AuthorSerializer(read_only=True)
    image = serializers.ImageField(source="file", read_only=True)
    upload_image = ImageUploadField(max_px=1280, required=False, write_only=True)
    background = serializers.ChoiceField(choices=BACKGROUNDS, required=False)
    comment_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = StatusUpdate
        fields = ["id", "author", "text", "image", "upload_image", "background", "status", "comment_count", "created_at", "expires_at"]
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


class StatusCommentSerializer(serializers.ModelSerializer):
    author = AuthorSerializer(read_only=True)
    text = serializers.CharField(max_length=500)
    parent = serializers.UUIDField(source="parent_id", required=False, allow_null=True)
    like_count = serializers.IntegerField(read_only=True, default=0)
    liked = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = StatusComment
        fields = ["id", "author", "text", "parent", "like_count", "liked", "created_at"]

    def validate_text(self, value):
        if not value.strip():
            raise serializers.ValidationError("Write a comment first.")
        return value.strip()


class StatusComments(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def get(self, request, pk):
        item = get_object_or_404(visible_statuses(request.user), pk=pk)
        visible = visible_status_comments(request.user).filter(status_update=item)
        qs = (visible.filter(Q(parent=None) | Q(parent__in=visible.values("id"))).select_related("author")
              .annotate(like_count=Count("likes", distinct=True),
                        liked=Exists(StatusCommentLike.objects.filter(comment=OuterRef("pk"), user=request.user)))[:300])
        return Response(StatusCommentSerializer(qs, many=True).data)

    def post(self, request, pk):
        from .views import require_interaction

        require_interaction(request.user)
        item = get_object_or_404(visible_statuses(request.user), pk=pk)
        if item.status != ContentStatus.VISIBLE:
            return Response({"detail": "Comments open once this status is approved."}, status=status.HTTP_400_BAD_REQUEST)
        s = StatusCommentSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        parent = None
        if s.validated_data.get("parent_id"):
            parent = visible_status_comments(request.user).filter(status_update=item, pk=s.validated_data["parent_id"]).first()
            if parent is None:
                return Response({"parent": ["That comment isn't there any more."]}, status=status.HTTP_400_BAD_REQUEST)
            parent = parent.parent or parent
        comment = StatusComment.objects.create(status_update=item, author=request.user, text=s.validated_data["text"], parent=parent)
        triggers.new_status_comment(comment)
        return Response(StatusCommentSerializer(comment).data, status=status.HTTP_201_CREATED)


class StatusCommentDetail(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def delete(self, request, pk):
        c = get_object_or_404(StatusComment, pk=pk, author=request.user)
        c.status = ContentStatus.DELETED
        c.save(update_fields=["status", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class StatusCommentLikeView(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def put(self, request, pk):
        from .views import require_interaction

        require_interaction(request.user)
        comment = get_object_or_404(visible_status_comments(request.user), pk=pk)
        StatusCommentLike.objects.get_or_create(comment=comment, user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request, pk):
        StatusCommentLike.objects.filter(comment_id=pk, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
