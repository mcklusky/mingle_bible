import uuid

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.generics import ListAPIView
from rest_framework.pagination import CursorPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification, PushSubscription


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "type", "title", "body", "link", "read_at", "created_at"]


class NewestFirst(CursorPagination):
    page_size = 30
    ordering = "-created_at"


class NotificationList(ListAPIView):
    """GET /api/notifications/ — mine, newest first; response adds `unread` count."""

    serializer_class = NotificationSerializer
    pagination_class = NewestFirst

    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user)

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        response.data["unread"] = self.get_queryset().filter(read_at__isnull=True).count()
        return response


class MarkRead(APIView):
    """POST /api/notifications/read/ {ids: [...]} or {all: true}"""

    def post(self, request):
        qs = Notification.objects.filter(user=request.user, read_at__isnull=True)
        if request.data.get("all") is not True:
            ids = request.data.get("ids")
            if not isinstance(ids, list) or not ids:
                return Response({"detail": "Send ids or all: true."}, status=status.HTTP_400_BAD_REQUEST)
            try:
                qs = qs.filter(id__in=[uuid.UUID(str(i)) for i in ids[:100]])
            except ValueError:
                return Response({"detail": "Invalid ids."}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"marked": qs.update(read_at=timezone.now())})


class SubscriptionSerializer(serializers.Serializer):
    endpoint = serializers.URLField(max_length=500)
    keys = serializers.DictField(child=serializers.CharField(max_length=200))

    def validate_endpoint(self, value):
        if not value.startswith("https://"):
            raise serializers.ValidationError("Push endpoints must use https.")
        return value

    def validate_keys(self, value):
        if set(value) != {"p256dh", "auth"}:
            raise serializers.ValidationError("Expected p256dh and auth keys.")
        return value


class PushSubscriptionView(APIView):
    """GET: VAPID public key for the browser. POST: save this browser's subscription. DELETE {endpoint}: remove it."""

    def get(self, request):
        return Response({"public_key": settings.VAPID_PUBLIC_KEY or None})

    def post(self, request):
        s = SubscriptionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        # An endpoint belongs to one browser; if another account logs in there, it moves to that account.
        PushSubscription.objects.update_or_create(
            endpoint=s.validated_data["endpoint"],
            defaults={"user": request.user, "keys": s.validated_data["keys"],
                      "user_agent": request.META.get("HTTP_USER_AGENT", "")[:255]},
        )
        return Response(status=status.HTTP_201_CREATED)

    def delete(self, request):
        PushSubscription.objects.filter(user=request.user, endpoint=request.data.get("endpoint", "")).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
