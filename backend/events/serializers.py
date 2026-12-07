from datetime import timedelta
from urllib.parse import quote

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from common.images import ImageUploadField
from org.models import GatheringPlace

from .models import AgendaItem, Event, Registration
from .rules import can_manage_audience


class EventSerializer(serializers.ModelSerializer):
    """Read and write. Computed fields come from annotations added in EventViewSet.get_queryset."""

    gathering_place = serializers.PrimaryKeyRelatedField(queryset=GatheringPlace.objects.filter(is_active=True))
    gathering_place_name = serializers.CharField(source="gathering_place.name", read_only=True)
    organizer = serializers.CharField(source="created_by.display_name", read_only=True)
    status = serializers.ChoiceField(choices=[Event.Status.DRAFT, Event.Status.PUBLISHED], required=False)
    confirmed_count = serializers.IntegerField(read_only=True)
    spots_left = serializers.SerializerMethodField()
    my_registration = serializers.CharField(read_only=True, allow_null=True)
    my_payment = serializers.CharField(read_only=True, allow_null=True)
    can_manage = serializers.BooleanField(read_only=True)
    share_url = serializers.SerializerMethodField()
    whatsapp_url = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = [
            "id", "kind", "title", "description", "gathering_place", "gathering_place_name", "pickup_points",
            "audience_scope", "audience_scope_id", "friends_welcome",
            "starts_at", "ends_at", "venue_name", "venue_address", "map_url",
            "capacity", "registration_deadline", "requires_approval", "cost_text", "price", "momo_number", "momo_name", "requirements",
            "cover_image", "status", "organizer",
            "confirmed_count", "spots_left", "my_registration", "my_payment", "can_manage", "share_url", "whatsapp_url",
        ]
        read_only_fields = ["cover_image"]
        extra_kwargs = {"capacity": {"min_value": 1}, "price": {"min_value": 0}}

    def validate_pickup_points(self, points):
        if not isinstance(points, list) or len(points) > 10 or not all(isinstance(p, str) and 0 < len(p.strip()) <= 80 for p in points):
            raise serializers.ValidationError("Give up to 10 pickup points, each up to 80 characters.")
        return [p.strip() for p in points]

    def get_spots_left(self, event):
        if event.capacity is None:
            return None
        return max(event.capacity - getattr(event, "confirmed_count", 0), 0)

    def get_share_url(self, event):
        return f"{settings.FRONTEND_URL}/events/{event.id}"

    def get_whatsapp_url(self, event):
        when = timezone.localtime(event.starts_at).strftime("%a %d %b, %H:%M")
        return "https://wa.me/?text=" + quote(f"{event.title} ({when})\n{self.get_share_url(event)}")

    def validate(self, data):
        get = lambda f: data.get(f, getattr(self.instance, f, None))  # noqa: E731  (PATCH: fall back to saved values)
        if self.instance and self.instance.status in (Event.Status.CANCELLED, Event.Status.COMPLETED):
            raise serializers.ValidationError("A cancelled or completed event can't be edited.")
        if get("ends_at") <= get("starts_at"):
            raise serializers.ValidationError({"ends_at": "The event must end after it starts."})
        deadline = get("registration_deadline")
        if deadline and deadline > get("starts_at"):
            raise serializers.ValidationError({"registration_deadline": "Registration must close before the event starts."})
        if not self.instance and get("starts_at") <= timezone.now():
            raise serializers.ValidationError({"starts_at": "Choose a time in the future."})
        user = self.context["request"].user
        if "audience_scope" in data or "audience_scope_id" in data:
            if not can_manage_audience(user, get("audience_scope"), get("audience_scope_id")):
                raise serializers.ValidationError({"audience_scope": "You can't create events for this audience."})
        return data


class AgendaItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = AgendaItem
        fields = ["id", "starts_at", "ends_at", "title", "speaker", "room"]

    def validate(self, d):
        event = self.context["event"]
        if d.get("ends_at") and d["ends_at"] <= d["starts_at"]:
            raise serializers.ValidationError({"ends_at": "A session must end after it starts."})
        day = timedelta(days=1)  # allow early arrival / late finish around the event itself
        if not (event.starts_at - day <= d["starts_at"] <= event.ends_at + day):
            raise serializers.ValidationError({"starts_at": "Sessions must fall within the event's dates."})
        return d


class PaySerializer(serializers.Serializer):
    reference = serializers.RegexField(r"^[A-Za-z0-9.\-]{4,40}$", error_messages={"invalid": "Enter the transaction ID from your MoMo message."})
    payer_phone = serializers.CharField(max_length=20, required=False, allow_blank=True)


class CoverSerializer(serializers.Serializer):
    cover_image = ImageUploadField(max_px=1200)


class RegistrationSerializer(serializers.ModelSerializer):
    """Leader view of who registered. Phone shown only if the person allowed it."""

    name = serializers.CharField(source="user.display_name")
    membership_type = serializers.CharField(source="user.membership_type")
    ward = serializers.CharField(source="user.ward.name", default=None)
    phone = serializers.SerializerMethodField()

    checked_in_at = serializers.DateTimeField(source="check_in.checked_in_at", default=None)
    payment_status = serializers.CharField(source="payment.status", default=None)
    payment_method = serializers.CharField(source="payment.method", default=None)
    payment_reference = serializers.CharField(source="payment.reference", default=None)

    class Meta:
        model = Registration
        fields = ["id", "status", "name", "membership_type", "ward", "phone", "pickup_point", "checked_in_at",
                  "payment_status", "payment_method", "payment_reference", "created_at", "updated_at"]

    def get_phone(self, reg):
        return reg.user.phone if reg.user.privacy_show_phone else None


class DecisionSerializer(serializers.Serializer):
    approve = serializers.BooleanField()


class ScanSerializer(serializers.Serializer):
    payload = serializers.CharField(max_length=200)


class ManualCheckInSerializer(serializers.Serializer):
    registration_id = serializers.UUIDField()


class CheckInMemberSerializer(serializers.Serializer):
    """Enough for the organizer to recognise the person at the door. No phone, no ids beyond the user id."""

    id = serializers.UUIDField()
    display_name = serializers.CharField()
    photo = serializers.ImageField()
    membership_type = serializers.CharField()
    ward = serializers.CharField(source="ward.name", default=None)


class CheckInSearchSerializer(serializers.ModelSerializer):
    registration_id = serializers.UUIDField(source="id")
    member = CheckInMemberSerializer(source="user")
    checked_in_at = serializers.DateTimeField(source="check_in.checked_in_at", default=None)

    class Meta:
        model = Registration
        fields = ["registration_id", "status", "member", "checked_in_at"]
