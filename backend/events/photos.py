"""Event photo albums. Anyone who can see the event sees its album; people checked in to it (and its organisers)
add photos once it has started. The uploader or an organiser can delete one; anyone can report it, and
moderators hide it through the usual moderation queue.

Likes: PUT/DELETE /api/events/photos/<photo_id>/like/.
Comments: GET/POST /api/events/photos/<photo_id>/comments/ {text, parent?} (flat, replies carry `parent`),
DELETE /api/events/photos/comments/<id>/ (my own), PUT/DELETE /api/events/photos/comments/<id>/like/."""

from django.db.models import Count, Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import MODERATOR_ROLES, IsOnboarded, scoped_places
from common.images import ImageUploadField
from community.models import ContentStatus
from messaging.rules import blocked_ids
from notifications import triggers

from . import rules
from .models import CheckIn, Event, EventPhoto, EventPhotoLike, PhotoComment, PhotoCommentLike

PERMS = [IsAuthenticated, IsOnboarded]
CAN_UPLOAD = (User.Status.ACTIVE, User.Status.LIMITED)


class UploadSerializer(serializers.Serializer):
    file = ImageUploadField(max_px=1600)
    text = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")


def visible_photos(user):
    return EventPhoto.objects.filter(status=ContentStatus.VISIBLE, event__in=Event.objects.filter(rules.visible_q(user)).values("id"))


def visible_photo_comments(user):
    return (PhotoComment.objects.filter(status=ContentStatus.VISIBLE, photo__in=visible_photos(user).values("id"))
            .exclude(author_id__in=blocked_ids(user)))


def moderated_photo_comments(user):
    return PhotoComment.objects.filter(photo__in=moderated_photos(user).values("id"))


def moderated_photos(user):
    """Photos at events the user runs, or at gathering places they moderate."""
    places = scoped_places(user, MODERATOR_ROLES)["gathering_place"]
    events = Event.objects.filter(rules.manage_q(user) | Q(gathering_place__in=places))
    return EventPhoto.objects.filter(event__in=events.values("id"))


def _can_upload(user, event, manages):
    if user.status not in CAN_UPLOAD or event.status in (Event.Status.DRAFT, Event.Status.CANCELLED):
        return False
    if event.starts_at > timezone.now():
        return False
    return manages or CheckIn.objects.filter(event=event, user=user).exists()


def _row(request, p, user, manages):
    a = p.author
    return {
        "id": p.id, "url": request.build_absolute_uri(p.file.url), "width": p.width, "height": p.height, "text": p.text,
        "created_at": p.created_at, "mine": p.author_id == user.id, "can_delete": manages or p.author_id == user.id,
        "comment_count": getattr(p, "comment_count", 0),
        "like_count": getattr(p, "like_count", 0), "liked": getattr(p, "liked", False),
        "author": {"id": a.id, "display_name": a.display_name, "photo": request.build_absolute_uri(a.photo.url) if a.photo else None},
    }


class EventPhotos(APIView):
    """GET /api/events/<id>/photos/ → {can_upload, photos} · POST multipart {file, text?}"""

    permission_classes = PERMS
    parser_classes = [MultiPartParser]
    throttle_scope = "upload"  # per IP, see settings.DEFAULT_THROTTLE_RATES

    def _event(self, request, pk):
        event = get_object_or_404(Event.objects.filter(rules.visible_q(request.user)), pk=pk)
        return event, Event.objects.filter(rules.manage_q(request.user), pk=pk).exists()

    def get(self, request, pk):
        event, manages = self._event(request, pk)
        shown = Q(comments__status=ContentStatus.VISIBLE) & (Q(comments__parent=None) | Q(comments__parent__status=ContentStatus.VISIBLE))
        photos = (event.photos.filter(status=ContentStatus.VISIBLE).select_related("author")
                  .annotate(comment_count=Count("comments", filter=shown, distinct=True),
                            like_count=Count("likes", distinct=True),
                            liked=Exists(EventPhotoLike.objects.filter(photo=OuterRef("pk"), user=request.user))))
        return Response({"can_upload": _can_upload(request.user, event, manages),
                         "photos": [_row(request, p, request.user, manages) for p in photos]})

    def post(self, request, pk):
        event, manages = self._event(request, pk)
        if not _can_upload(request.user, event, manages):
            msg = "Photos open when the event starts." if event.starts_at > timezone.now() else "Only people checked in to this event can add photos."
            return Response({"detail": msg}, status=403)
        if event.photos.filter(author=request.user).exclude(status=ContentStatus.DELETED).count() >= EventPhoto.MAX_PER_PERSON:
            return Response({"detail": f"You can add up to {EventPhoto.MAX_PER_PERSON} photos to an event."}, status=400)
        s = UploadSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        photo = EventPhoto.objects.create(event=event, author=request.user, file=s.validated_data["file"], text=s.validated_data["text"].strip())
        return Response(_row(request, photo, request.user, manages), status=status.HTTP_201_CREATED)


class EventPhotoDetail(APIView):
    """DELETE /api/events/<id>/photos/<photo_id>/: the uploader or an organiser removes it for good."""

    permission_classes = PERMS

    def delete(self, request, pk, photo_id):
        photo = get_object_or_404(EventPhoto, pk=photo_id, event_id=pk)
        manages = Event.objects.filter(rules.manage_q(request.user), pk=pk).exists()
        if photo.author_id != request.user.id and not manages:
            return Response({"detail": "Not found."}, status=404)
        photo.file.delete(save=False)
        photo.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PhotoCommentSerializer(serializers.ModelSerializer):
    author = serializers.SerializerMethodField()
    text = serializers.CharField(max_length=500)
    parent = serializers.UUIDField(source="parent_id", required=False, allow_null=True)
    like_count = serializers.IntegerField(read_only=True, default=0)
    liked = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = PhotoComment
        fields = ["id", "author", "text", "parent", "like_count", "liked", "created_at"]

    def get_author(self, c):
        a = c.author
        return {"id": str(a.id), "display_name": a.display_name, "photo": a.photo.url if a.photo else None}

    def validate_text(self, value):
        if not value.strip():
            raise serializers.ValidationError("Write a comment first.")
        return value.strip()


class PhotoComments(APIView):
    permission_classes = PERMS

    def get(self, request, photo_id):
        photo = get_object_or_404(visible_photos(request.user), pk=photo_id)
        visible = visible_photo_comments(request.user).filter(photo=photo)
        qs = (visible.filter(Q(parent=None) | Q(parent__in=visible.values("id"))).select_related("author")
              .annotate(like_count=Count("likes", distinct=True),
                        liked=Exists(PhotoCommentLike.objects.filter(comment=OuterRef("pk"), user=request.user)))[:300])
        return Response(PhotoCommentSerializer(qs, many=True).data)

    def post(self, request, photo_id):
        from community.views import require_interaction

        require_interaction(request.user)
        photo = get_object_or_404(visible_photos(request.user), pk=photo_id)
        s = PhotoCommentSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        parent = None
        if s.validated_data.get("parent_id"):
            parent = visible_photo_comments(request.user).filter(photo=photo, pk=s.validated_data["parent_id"]).first()
            if parent is None:
                return Response({"parent": ["That comment isn't there any more."]}, status=status.HTTP_400_BAD_REQUEST)
            parent = parent.parent or parent
        comment = PhotoComment.objects.create(photo=photo, author=request.user, text=s.validated_data["text"], parent=parent)
        triggers.new_photo_comment(comment)
        return Response(PhotoCommentSerializer(comment).data, status=status.HTTP_201_CREATED)


class PhotoCommentDetail(APIView):
    permission_classes = PERMS

    def delete(self, request, pk):
        c = get_object_or_404(PhotoComment, pk=pk, author=request.user)
        c.status = ContentStatus.DELETED
        c.save(update_fields=["status", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class PhotoCommentLikeView(APIView):
    permission_classes = PERMS

    def put(self, request, pk):
        from community.views import require_interaction

        require_interaction(request.user)
        comment = get_object_or_404(visible_photo_comments(request.user), pk=pk)
        PhotoCommentLike.objects.get_or_create(comment=comment, user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request, pk):
        PhotoCommentLike.objects.filter(comment_id=pk, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class EventPhotoLikeView(APIView):
    permission_classes = PERMS

    def put(self, request, photo_id):
        from community.views import require_interaction

        require_interaction(request.user)
        photo = get_object_or_404(visible_photos(request.user), pk=photo_id)
        EventPhotoLike.objects.get_or_create(photo=photo, user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request, photo_id):
        EventPhotoLike.objects.filter(photo_id=photo_id, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
