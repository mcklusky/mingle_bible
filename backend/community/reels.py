"""Reels: short videos, newest first, for everyone signed up (like the gathering place feed).

GET    /api/reels/?before=<iso>   20 at a time; my own processing/failed/pending ones are included for me
POST   /api/reels/                {video, text?}   multipart, up to 100 MB; compressed before it shows
DELETE /api/reels/<id>/           my own
PUT    /api/reels/<id>/like/      DELETE to unlike
GET    /api/reels/<id>/comments/  oldest first, flat (replies carry `parent`); POST {text, parent?}
DELETE /api/reels/comments/<id>/  my own comment
PUT    /api/reels/comments/<id>/like/   DELETE to unlike
"""
import os

from django.db.models import Count, Exists, OuterRef, Q
from django.utils.dateparse import parse_datetime
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import MODERATOR_ROLES, IsOnboarded, scoped_places
from messaging.rules import blocked_ids

from . import rules
from notifications import triggers

from .models import ContentStatus, Reel, ReelComment, ReelCommentLike, ReelLike
from .serializers import AuthorSerializer

MAX_BYTES = 100 * 1024 * 1024
VIDEO_TYPES = {".mp4", ".mov", ".m4v", ".webm", ".3gp", ".mkv"}
PAGE = 20


def visible_reels(user):
    others = Q(state=Reel.State.READY, status=ContentStatus.VISIBLE)
    mine = Q(author=user) & ~Q(status__in=[ContentStatus.DELETED, ContentStatus.HIDDEN])
    return (Reel.objects.filter(others | mine).exclude(author_id__in=blocked_ids(user))
            .select_related("author")
            .annotate(like_count=Count("reellike", distinct=True),
                      comment_count=Count("comments", distinct=True, filter=Q(comments__status=ContentStatus.VISIBLE) & (
                          Q(comments__parent=None) | Q(comments__parent__status=ContentStatus.VISIBLE))),
                      liked=Exists(ReelLike.objects.filter(reel=OuterRef("pk"), user=user))))


def moderated_reels(user):
    return Reel.objects.filter(gathering_place__in=scoped_places(user, MODERATOR_ROLES)["gathering_place"])


def visible_reel_comments(user):
    return ReelComment.objects.filter(status=ContentStatus.VISIBLE, reel__in=visible_reels(user).values("id")).exclude(author_id__in=blocked_ids(user))


def moderated_reel_comments(user):
    return ReelComment.objects.filter(reel__in=moderated_reels(user).values("id"))


class ReelSerializer(serializers.ModelSerializer):
    author = AuthorSerializer(read_only=True)
    upload = serializers.FileField(write_only=True)
    like_count = serializers.IntegerField(read_only=True, default=0)
    comment_count = serializers.IntegerField(read_only=True, default=0)
    liked = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = Reel
        fields = ["id", "author", "text", "video", "poster", "duration", "state", "fail_reason", "status",
                  "like_count", "comment_count", "liked", "upload", "created_at"]
        read_only_fields = ["video", "poster", "duration", "state", "fail_reason", "status"]

    def validate_upload(self, f):
        if f.size > MAX_BYTES:
            raise serializers.ValidationError("That video is too big. Keep it under 100 MB (30 seconds is plenty).")
        if os.path.splitext(f.name)[1].lower() not in VIDEO_TYPES or not (f.content_type or "").startswith("video/"):
            raise serializers.ValidationError("Choose a video file.")
        return f


class ReelList(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def get(self, request):
        qs = visible_reels(request.user)
        before = parse_datetime(request.query_params.get("before", ""))
        if before:
            qs = qs.filter(created_at__lt=before)
        page = list(qs[:PAGE + 1])
        return Response({
            "results": ReelSerializer(page[:PAGE], many=True).data,
            "next": page[PAGE - 1].created_at.isoformat() if len(page) > PAGE else None,
        })

    def post(self, request):
        from .views import require_interaction

        require_interaction(request.user)
        s = ReelSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        reel = Reel.objects.create(
            author=request.user, gathering_place_id=request.user.home_gathering_place_id,
            text=s.validated_data.get("text", "").strip(), source=s.validated_data["upload"],
            status=rules.initial_post_status(request.user),
        )
        return Response(ReelSerializer(visible_reels(request.user).get(pk=reel.pk)).data, status=status.HTTP_201_CREATED)


class ReelDetail(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def delete(self, request, pk):
        reel = get_object_or_404(Reel, pk=pk, author=request.user)
        reel.status = ContentStatus.DELETED
        reel.source.delete(save=False)
        reel.save(update_fields=["status", "source", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReelLikeView(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def put(self, request, pk):
        from .views import require_interaction

        require_interaction(request.user)
        reel = get_object_or_404(visible_reels(request.user), pk=pk)
        ReelLike.objects.get_or_create(reel=reel, user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request, pk):
        ReelLike.objects.filter(reel_id=pk, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReelCommentSerializer(serializers.ModelSerializer):
    author = AuthorSerializer(read_only=True)
    text = serializers.CharField(max_length=500)
    parent = serializers.UUIDField(source="parent_id", required=False, allow_null=True)
    like_count = serializers.IntegerField(read_only=True, default=0)
    liked = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = ReelComment
        fields = ["id", "author", "text", "parent", "like_count", "liked", "created_at"]

    def validate_text(self, value):
        if not value.strip():
            raise serializers.ValidationError("Write a comment first.")
        return value.strip()


class ReelComments(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def get(self, request, pk):
        reel = get_object_or_404(visible_reels(request.user), pk=pk)
        visible = visible_reel_comments(request.user).filter(reel=reel)
        qs = (visible.filter(Q(parent=None) | Q(parent__in=visible.values("id")))  # replies only under a visible comment
              .select_related("author")
              .annotate(like_count=Count("likes", distinct=True),
                        liked=Exists(ReelCommentLike.objects.filter(comment=OuterRef("pk"), user=request.user)))[:300])
        return Response(ReelCommentSerializer(qs, many=True).data)

    def post(self, request, pk):
        from .views import require_interaction

        require_interaction(request.user)
        reel = get_object_or_404(visible_reels(request.user), pk=pk)
        if reel.state != Reel.State.READY or reel.status != ContentStatus.VISIBLE:
            return Response({"detail": "Comments open once this reel is live."}, status=status.HTTP_400_BAD_REQUEST)
        s = ReelCommentSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        parent = None
        if s.validated_data.get("parent_id"):
            parent = visible_reel_comments(request.user).filter(reel=reel, pk=s.validated_data["parent_id"]).first()
            if parent is None:
                return Response({"parent": ["That comment isn't there any more."]}, status=status.HTTP_400_BAD_REQUEST)
            parent = parent.parent or parent
        comment = ReelComment.objects.create(reel=reel, author=request.user, text=s.validated_data["text"], parent=parent)
        triggers.new_reel_comment(comment)
        return Response(ReelCommentSerializer(comment).data, status=status.HTTP_201_CREATED)


class ReelCommentDetail(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def delete(self, request, pk):
        c = get_object_or_404(ReelComment, pk=pk, author=request.user)
        c.status = ContentStatus.DELETED
        c.save(update_fields=["status", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReelCommentLikeView(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def put(self, request, pk):
        from .views import require_interaction

        require_interaction(request.user)
        comment = get_object_or_404(visible_reel_comments(request.user), pk=pk)
        ReelCommentLike.objects.get_or_create(comment=comment, user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request, pk):
        ReelCommentLike.objects.filter(comment_id=pk, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
