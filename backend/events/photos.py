"""Event photo albums. Anyone who can see the event sees its album; people checked in to it (and its organisers)
add photos once it has started. The uploader or an organiser can delete one; anyone can report it, and
moderators hide it through the usual moderation queue."""

from django.db.models import Q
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

from . import rules
from .models import CheckIn, Event, EventPhoto

PERMS = [IsAuthenticated, IsOnboarded]
CAN_UPLOAD = (User.Status.ACTIVE, User.Status.LIMITED)


class UploadSerializer(serializers.Serializer):
    file = ImageUploadField(max_px=1600)
    text = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")


def visible_photos(user):
    return EventPhoto.objects.filter(status=ContentStatus.VISIBLE, event__in=Event.objects.filter(rules.visible_q(user)).values("id"))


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
        photos = event.photos.filter(status=ContentStatus.VISIBLE).select_related("author")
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
