from io import BytesIO

from django.core.files.base import ContentFile
from django.utils import timezone
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework import serializers

from org.models import GatheringPlace, Ward

from . import otp
from .models import Interest, MemberApproval, User

MAX_PHOTO_BYTES = 5 * 1024 * 1024
PHOTO_SIZE = 512


def is_adult(dob, today):
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day)) >= 18


def mask_phone(phone):
    return phone[:6] + "*" * (len(phone) - 8) + phone[-2:]


class PhoneSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=32)

    def validate_phone(self, value):
        try:
            return otp.normalize_phone(value)
        except otp.OTPError as e:
            raise serializers.ValidationError(str(e))


class VerifySerializer(PhoneSerializer):
    code = serializers.RegexField(r"^\s*\d{6}\s*$", error_messages={"invalid": "Enter the 6-digit code."})


class InterestSerializer(serializers.ModelSerializer):
    class Meta:
        model = Interest
        fields = ["id", "name"]


class MeSerializer(serializers.ModelSerializer):
    """GET and PATCH /api/me/. Org placement and status change only through onboarding/approval."""

    roles = serializers.SerializerMethodField()
    approval = serializers.SerializerMethodField()
    onboarded = serializers.SerializerMethodField()
    interests = serializers.PrimaryKeyRelatedField(many=True, queryset=Interest.objects.all(), required=False)
    bio = serializers.CharField(max_length=300, allow_blank=True, required=False)

    class Meta:
        model = User
        fields = [
            "id", "phone", "email", "first_name", "last_name", "display_name", "bio", "photo",
            "interests", "privacy_show_phone", "wants_to_learn_more",
            "membership_type", "ward", "home_gathering_place", "status", "onboarded", "approval", "roles",
        ]
        read_only_fields = ["id", "phone", "photo", "membership_type", "ward", "home_gathering_place", "status"]

    def get_roles(self, user):
        return list(user.roles.filter(active=True).values("role", "scope_type", "scope_id"))

    def get_onboarded(self, user):
        return bool(user.membership_type)

    def get_approval(self, user):
        a = user.approvals.order_by("-decided_at").first()
        return {"decision": a.decision, "reason": a.reason, "decided_at": a.decided_at} if a else None

    def validate_display_name(self, value):
        if not value.strip():
            raise serializers.ValidationError("Display name can't be empty.")
        return value.strip()

    def validate_wants_to_learn_more(self, value):
        if value and self.instance.membership_type != User.Membership.FRIEND:
            raise serializers.ValidationError("Only for friends of the Church.")
        return value


class OnboardingSerializer(serializers.Serializer):
    date_of_birth = serializers.DateField()
    accept_terms = serializers.BooleanField()
    membership_type = serializers.ChoiceField(choices=User.Membership.choices)
    ward = serializers.PrimaryKeyRelatedField(queryset=Ward.objects.filter(is_active=True), required=False)
    home_gathering_place = serializers.PrimaryKeyRelatedField(queryset=GatheringPlace.objects.filter(is_active=True))
    invite_code = serializers.UUIDField(required=False)
    wants_to_learn_more = serializers.BooleanField(default=False)
    first_name = serializers.CharField(max_length=60)
    last_name = serializers.CharField(max_length=60, required=False, allow_blank=True)
    display_name = serializers.CharField(max_length=60, required=False, allow_blank=True)
    interests = serializers.PrimaryKeyRelatedField(many=True, queryset=Interest.objects.all(), required=False)

    def validate_date_of_birth(self, dob):
        today = timezone.localdate()
        if dob > today:
            raise serializers.ValidationError("Enter your real date of birth.")
        if not is_adult(dob, today):
            raise serializers.ValidationError("Mingle Bible is for young adults aged 18 and over.")
        return dob

    def validate_accept_terms(self, value):
        if not value:
            raise serializers.ValidationError("Please accept the terms, privacy policy and community guidelines.")
        return value

    def validate_invite_code(self, code):
        inviter = User.objects.filter(pk=code, status__in=[User.Status.ACTIVE, User.Status.LIMITED]).first()
        if inviter is None or inviter == self.context["request"].user:
            raise serializers.ValidationError("This invite link is not valid.")
        return inviter

    def validate(self, data):
        member = data["membership_type"] == User.Membership.MEMBER
        if member and not data.get("ward"):
            raise serializers.ValidationError({"ward": "Choose your ward."})
        if not member:
            data.pop("ward", None)  # friends are not placed in a ward
        else:
            data["wants_to_learn_more"] = False
        return data

    def save(self, user):
        d = self.validated_data
        user.date_of_birth = d["date_of_birth"]
        user.terms_accepted_at = timezone.now()
        user.membership_type = d["membership_type"]
        user.ward = d.get("ward")
        user.home_gathering_place = d["home_gathering_place"]
        user.invited_by = d.get("invite_code")
        user.wants_to_learn_more = d["wants_to_learn_more"]
        user.first_name = d["first_name"].strip()
        user.last_name = d.get("last_name", "").strip()
        user.display_name = d.get("display_name", "").strip() or user.first_name
        # Members wait for leader approval; friends get limited access right away (02-MVP 2.1).
        user.status = User.Status.PENDING if user.membership_type == User.Membership.MEMBER else User.Status.LIMITED
        user.save()
        user.interests.set(d.get("interests", []))
        return user


class PhotoSerializer(serializers.Serializer):
    photo = serializers.FileField()

    def validate_photo(self, f):
        if f.size > MAX_PHOTO_BYTES:
            raise serializers.ValidationError("Photo must be under 5 MB.")
        try:
            img = Image.open(f)
            if img.format not in ("JPEG", "PNG", "WEBP"):
                raise serializers.ValidationError("Use a JPG, PNG or WebP photo.")
            img.load()
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise serializers.ValidationError("That file is not a photo we can read.")
        # Re-encoding drops EXIF (including GPS location); exif_transpose keeps the photo the right way up.
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((PHOTO_SIZE, PHOTO_SIZE))
        out = BytesIO()
        img.save(out, "WEBP", quality=80)
        return ContentFile(out.getvalue(), name="photo.webp")


class PendingMemberSerializer(serializers.ModelSerializer):
    phone = serializers.SerializerMethodField()
    ward = serializers.CharField(source="ward.name")
    stake = serializers.CharField(source="ward.stake.name")

    class Meta:
        model = User
        fields = ["id", "first_name", "last_name", "display_name", "photo", "phone", "ward", "stake", "created_at"]

    def get_phone(self, user):
        return mask_phone(user.phone)


class DecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=MemberApproval.Decision.choices)
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")

    def validate(self, data):
        if data["decision"] == MemberApproval.Decision.REJECTED and not data["reason"].strip():
            raise serializers.ValidationError({"reason": "Give a reason so the person knows what to do next."})
        return data
