import uuid

from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Prefetch, Q, Subquery
from django.shortcuts import get_object_or_404
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import CursorPagination
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOnboarded
from moderation.models import audit
from notifications import triggers

from . import rules
from .models import Comment, CommentLike, ContentStatus, Post, PostImage, Reaction
from .serializers import CommentSerializer, PinSerializer, PostSerializer, ReactionSerializer


class NewestFirst(CursorPagination):
    page_size = 20
    ordering = "-created_at"


class OldestFirst(CursorPagination):
    page_size = 200  # replies are grouped under their comment on the page, so keep a thread together
    ordering = "created_at"


def require_interaction(user):
    if user.status not in rules.CAN_INTERACT:
        raise PermissionDenied(
            "You can join in once your membership is approved."
            if user.status == user.Status.PENDING
            else "Your account can't post right now."
        )


class PostViewSet(mixins.CreateModelMixin, mixins.DestroyModelMixin, viewsets.ReadOnlyModelViewSet):
    """
    GET  /api/posts/?feed_type=&feed_id=   a feed, newest first (default: my gathering place)
    POST /api/posts/                        text and/or up to 4 images (multipart `upload_images`)
    GET/DELETE /api/posts/<id>/             DELETE: author only
    POST /api/posts/<id>/pin/ {pinned}     leaders who can announce in the feed
    GET/POST   /api/posts/<id>/comments/
    PUT/DELETE /api/posts/<id>/reaction/    {type: like|love|care|haha|wow|sad|pray|celebrate}
    """

    serializer_class = PostSerializer
    permission_classes = [IsAuthenticated, IsOnboarded]
    pagination_class = NewestFirst
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        user = self.request.user
        # replies under a hidden or deleted comment don't count (they aren't shown)
        visible_comments = Q(comments__status=ContentStatus.VISIBLE) & (Q(comments__parent=None) | Q(comments__parent__status=ContentStatus.VISIBLE))
        counts = {f"n_{t}": Count("reactions", filter=Q(reactions__type=t), distinct=True) for t in Reaction.Type.values}
        return (
            rules.visible_posts(user)
            .select_related("author")
            .prefetch_related("images", Prefetch(  # newest two comments, for the preview under each post
                "comments",
                queryset=Comment.objects.filter(status=ContentStatus.VISIBLE, parent=None).select_related("author").order_by("-created_at")[:2],
                to_attr="latest_comments",
            ))
            .annotate(
                comment_count=Count("comments", filter=visible_comments, distinct=True),
                my_reaction=Subquery(Reaction.objects.filter(post=OuterRef("pk"), user=user).values("type")[:1]),
                **counts,
            )
        )

    def list(self, request, *args, **kwargs):
        user = request.user
        feed_type = request.query_params.get("feed_type", Post.Feed.GATHERING_PLACE)
        raw_id = request.query_params.get("feed_id") or (user.home_gathering_place_id and str(user.home_gathering_place_id))
        if feed_type not in Post.Feed.values or not raw_id:
            raise ValidationError({"feed_type": "Choose a feed."})
        try:
            feed_id = uuid.UUID(raw_id)
        except ValueError:
            raise ValidationError({"feed_id": "Not a valid id."})
        if not rules.can_read_feed(user, feed_type, feed_id):
            raise PermissionDenied("You can't see this feed.")
        qs = self.get_queryset().filter(feed_type=feed_type, feed_id=feed_id)
        page = self.paginate_queryset(qs.filter(is_pinned=False))
        response = self.get_paginated_response(self.get_serializer(page, many=True).data)
        if not request.query_params.get("cursor"):  # pinned posts sit above the first page only
            response.data["pinned"] = self.get_serializer(qs.filter(is_pinned=True).order_by("-created_at"), many=True).data
        return response

    def create(self, request, *args, **kwargs):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        require_interaction(request.user)
        if not rules.can_post_to(request.user, d["feed_type"], d["feed_id"]):
            raise PermissionDenied("You can't post in this feed.")
        announce = d.get("is_announcement", False)
        topic = d.get("topic", "")
        if (announce or topic) and not rules.can_announce(request.user, d["feed_type"], d["feed_id"]):
            raise PermissionDenied("Only leaders of this feed can post announcements, study threads, devotionals or spotlights.")
        with transaction.atomic():
            post = Post.objects.create(
                author=request.user, feed_type=d["feed_type"], feed_id=d["feed_id"],
                text=d.get("text", "").strip(), is_announcement=announce, topic=topic, title=d.get("title", "").strip(),
                status=ContentStatus.VISIBLE if announce or topic else rules.initial_post_status(request.user),
            )
            if announce:
                audit(request, "announcement_posted", post, feed_type=post.feed_type, feed_id=str(post.feed_id))
                triggers.announcement(post)
            for i, img in enumerate(d.get("upload_images", [])):
                PostImage.objects.create(post=post, file=img, order=i)
        return Response(self.get_serializer(self.get_queryset().get(pk=post.pk)).data, status=status.HTTP_201_CREATED)

    @action(detail=False)
    def topic(self, request):
        """GET /api/posts/topic/?topic=study|devotional|spotlight  across every feed I can read, newest first."""
        topic = request.query_params.get("topic")
        if topic not in Post.Topic.values or not topic:
            raise ValidationError({"topic": "Choose a topic."})
        page = self.paginate_queryset(self.get_queryset().filter(topic=topic))
        return self.get_paginated_response(self.get_serializer(page, many=True).data)

    def destroy(self, request, *args, **kwargs):
        post = self.get_object()
        if post.author_id != request.user.id:
            raise PermissionDenied("You can only delete your own posts.")
        post.status = ContentStatus.DELETED
        post.save(update_fields=["status", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def pin(self, request, pk=None):
        s = PinSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        post = get_object_or_404(Post.objects.filter(rules.announce_q(request.user), status=ContentStatus.VISIBLE), pk=pk)
        post.is_pinned = s.validated_data["pinned"]
        post.save(update_fields=["is_pinned", "updated_at"])
        audit(request, "post_pinned" if post.is_pinned else "post_unpinned", post)
        return Response({"id": str(post.pk), "is_pinned": post.is_pinned})

    @action(detail=True, methods=["get", "post"])
    def comments(self, request, pk=None):
        post = self.get_object()
        if request.method == "GET":
            visible = post.comments.filter(status=ContentStatus.VISIBLE)
            qs = (visible.filter(Q(parent=None) | Q(parent__in=visible.values("id"))).select_related("author")
                  .annotate(like_count=Count("likes", distinct=True),
                            liked=Exists(CommentLike.objects.filter(comment=OuterRef("pk"), user=request.user))))
            paginator = OldestFirst()
            page = paginator.paginate_queryset(qs, request, view=self)
            return paginator.get_paginated_response(CommentSerializer(page, many=True, context={"request": request}).data)
        require_interaction(request.user)
        if post.status != ContentStatus.VISIBLE:
            raise PermissionDenied("Comments open once this post is approved.")
        s = CommentSerializer(data=request.data, context={"request": request})
        s.is_valid(raise_exception=True)
        parent = None
        if s.validated_data.get("parent_id"):
            parent = post.comments.filter(pk=s.validated_data["parent_id"], status=ContentStatus.VISIBLE).first()
            if parent is None:
                raise ValidationError({"parent": "That comment isn't there any more."})
            parent = parent.parent or parent
        comment = Comment.objects.create(post=post, author=request.user, text=s.validated_data["text"], parent=parent)
        triggers.new_comment(comment)
        return Response(CommentSerializer(comment, context={"request": request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["put", "delete"])
    def reaction(self, request, pk=None):
        post = self.get_object()
        if request.method == "DELETE":
            Reaction.objects.filter(post=post, user=request.user).delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        require_interaction(request.user)
        s = ReactionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        Reaction.objects.update_or_create(post=post, user=request.user, defaults={"type": s.validated_data["type"]})
        return Response({"type": s.validated_data["type"]})


class CommentDetail(APIView):
    """DELETE /api/comments/<id>/ my own.  PUT/DELETE /api/comments/<id>/like/ (see CommentLikeView)."""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def delete(self, request, comment_id):
        comment = get_object_or_404(Comment, pk=comment_id, author=request.user, status=ContentStatus.VISIBLE)
        comment.status = ContentStatus.DELETED
        comment.save(update_fields=["status", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class CommentLikeView(APIView):
    permission_classes = [IsAuthenticated, IsOnboarded]

    def put(self, request, comment_id):
        require_interaction(request.user)
        comment = get_object_or_404(Comment, pk=comment_id, status=ContentStatus.VISIBLE,
                                    post__in=rules.visible_posts(request.user).values("id"))
        CommentLike.objects.get_or_create(comment=comment, user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request, comment_id):
        CommentLike.objects.filter(comment_id=comment_id, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
