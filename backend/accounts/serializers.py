from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from common.images import ImageUploadField
from accounts import callings
from moderation.models import audit
from org.models import GatheringPlace, Stake, Ward

from . import otp
from .activation import activate_by_email
from .models import Interest, MemberApproval, MemberConversion, NameChange, User, WardChange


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


class OTPRequestSerializer(PhoneSerializer):
    email = serializers.EmailField(required=False, allow_blank=True)  # used only when OTP_CHANNEL is "email"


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
    stake = serializers.SerializerMethodField()
    interests = serializers.PrimaryKeyRelatedField(many=True, queryset=Interest.objects.all(), required=False)
    bio = serializers.CharField(max_length=300, allow_blank=True, required=False)

    class Meta:
        model = User
        fields = [
            "id", "phone", "email", "first_name", "last_name", "display_name", "bio", "photo",
            "interests", "calling", "gender", "privacy_show_phone", "celebrate_birthday", "sms_event_updates", "wants_to_learn_more", "language", "theme", "sounds",
            "membership_type", "ward", "stake", "home_gathering_place", "status", "suspended_until", "onboarded", "approval", "roles",
        ]
        # Email changes go through /api/me/email/ (two codes); real names through /api/me/name-change/ once approved.
        read_only_fields = ["id", "phone", "email", "photo", "membership_type", "ward", "home_gathering_place", "status", "suspended_until"]

    def get_roles(self, user):
        return list(user.roles.filter(active=True).values("role", "scope_type", "scope_id"))

    def get_stake(self, user):
        return user.ward.stake_id if user.ward_id else None

    def get_onboarded(self, user):
        return bool(user.membership_type)

    def get_approval(self, user):
        a = user.approvals.order_by("-decided_at", "-pk").first()
        return {"decision": a.decision, "reason": a.reason, "decided_at": a.decided_at} if a else None

    SOUND_KEYS = {"ringtone", "groupringtone", "ringback", "messagetone", "notifytone",
                  "requesttone", "reeltone", "statustone", "posttone"}

    def validate_sounds(self, value):
        # Partial: the sent choices are merged into the saved ones.
        if not isinstance(value, dict) or not all(
            k in self.SOUND_KEYS and isinstance(v, str) and v.isalnum() and len(v) <= 16 for k, v in value.items()
        ):
            raise serializers.ValidationError("Unknown sound setting.")
        return {**(self.instance.sounds if self.instance else {}), **value}

    def validate_display_name(self, value):
        if not value.strip():
            raise serializers.ValidationError("Display name can't be empty.")
        return value.strip()

    def _locked_name(self, field, value):
        value = value.strip()
        if self.instance.status != User.Status.PENDING and value != getattr(self.instance, field):
            raise serializers.ValidationError("Your real name can only be changed with a leader's approval. Use \u201cRequest a name change\u201d.")
        return value

    def validate_first_name(self, value):
        return self._locked_name("first_name", value)

    def validate_last_name(self, value):
        return self._locked_name("last_name", value)

    def validate_calling(self, value):
        if value and self.instance.membership_type != User.Membership.MEMBER:
            raise serializers.ValidationError("Only members can choose a calling.")
        return value

    def validate_wants_to_learn_more(self, value):
        if value and self.instance.membership_type != User.Membership.FRIEND:
            raise serializers.ValidationError("Only for friends of the Church.")
        return value


class OnboardingSerializer(serializers.Serializer):
    date_of_birth = serializers.DateField()
    accept_terms = serializers.BooleanField()
    accept_guidelines = serializers.BooleanField()
    membership_type = serializers.ChoiceField(choices=User.Membership.choices)
    ward = serializers.PrimaryKeyRelatedField(queryset=Ward.objects.filter(is_active=True), required=False)
    # A member whose ward isn't listed names it instead (decision 067).
    stake = serializers.PrimaryKeyRelatedField(queryset=Stake.objects.filter(is_active=True), required=False)
    new_ward_name = serializers.CharField(max_length=100, required=False, allow_blank=True)
    new_ward_type = serializers.ChoiceField(choices=Ward.Type.choices, default=Ward.Type.WARD)
    home_gathering_place = serializers.PrimaryKeyRelatedField(queryset=GatheringPlace.objects.filter(is_active=True))
    invite_code = serializers.UUIDField(required=False)
    wants_to_learn_more = serializers.BooleanField(default=False)
    first_name = serializers.CharField(max_length=60)
    last_name = serializers.CharField(max_length=60, required=False, allow_blank=True)
    display_name = serializers.CharField(max_length=60, required=False, allow_blank=True)
    interests = serializers.PrimaryKeyRelatedField(many=True, queryset=Interest.objects.all(), required=False)
    calling = serializers.ChoiceField(choices=callings.CHOICES, required=False, allow_blank=True)
    gender = serializers.ChoiceField(choices=User._meta.get_field("gender").choices)

    def validate_date_of_birth(self, dob):
        today = timezone.localdate()
        if dob > today:
            raise serializers.ValidationError("Enter your real date of birth.")
        if not is_adult(dob, today):
            raise serializers.ValidationError("Mingle Bible is for young adults aged 18 and over.")
        return dob

    def validate_accept_guidelines(self, value):
        if not value:
            raise serializers.ValidationError("Please agree to the community guidelines to join.")
        return value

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
        new_name = " ".join(data.pop("new_ward_name", "").split())
        if member and not data.get("ward") and new_name:
            if len(new_name) < 2:
                raise serializers.ValidationError({"new_ward_name": "Type the name of your ward or branch."})
            if not data.get("stake"):
                raise serializers.ValidationError({"stake": "Choose your stake."})
            existing = data["stake"].wards.filter(name__iexact=new_name).first()
            if existing and not existing.is_active:
                raise serializers.ValidationError({"new_ward_name": "That ward or branch is closed. Please choose another."})
            data["ward"] = existing or Ward(stake=data["stake"], name=new_name, type=data["new_ward_type"])
        if member and not data.get("ward"):
            raise serializers.ValidationError({"ward": "Choose your ward."})
        if member and not data.get("calling"):
            raise serializers.ValidationError({"calling": "Choose your calling, or \u201cNo calling right now\u201d."})
        if not member:
            data.pop("ward", None)  # friends are not placed in a ward
            data["calling"] = ""
        else:
            data["wants_to_learn_more"] = False
        return data

    @transaction.atomic
    def save(self, user):
        d = self.validated_data
        user.date_of_birth = d["date_of_birth"]
        user.terms_accepted_at = user.guidelines_accepted_at = timezone.now()
        user.membership_type = d["membership_type"]
        ward = d.get("ward")
        if ward is not None and ward._state.adding:
            ward.save()
            audit(self.context["request"], "ward_added_by_member", ward, stake=str(ward.stake_id), name=ward.name)
        user.ward = ward
        user.home_gathering_place = d["home_gathering_place"]
        user.invited_by = d.get("invite_code")
        user.wants_to_learn_more = d["wants_to_learn_more"]
        user.calling = d.get("calling", "")
        user.gender = d["gender"]
        user.first_name = d["first_name"].strip()
        user.last_name = d.get("last_name", "").strip()
        user.display_name = d.get("display_name", "").strip() or user.first_name
        # Friends get limited access right away (02-MVP 2.1). Members are active once their email is
        # confirmed; until then they wait as pending (a leader can still approve them).
        user.status = User.Status.PENDING if user.membership_type == User.Membership.MEMBER else User.Status.LIMITED
        user.save()
        user.interests.set(d.get("interests", []))
        activate_by_email(user)
        return user


class PhotoSerializer(serializers.Serializer):
    photo = ImageUploadField(max_px=512)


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
    decision = serializers.ChoiceField(
        choices=[(MemberApproval.Decision.APPROVED, "Approved"), (MemberApproval.Decision.REJECTED, "Rejected")]
    )
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")

    def validate(self, data):
        if data["decision"] == MemberApproval.Decision.REJECTED and not data["reason"].strip():
            raise serializers.ValidationError({"reason": "Give a reason so the person knows what to do next."})
        return data


class EmailChangeSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    code = serializers.RegexField(r"^\s*\d{6}\s*$", required=False, error_messages={"invalid": "Enter the 6-digit code."})
    old_code = serializers.RegexField(r"^\s*\d{6}\s*$", required=False, error_messages={"invalid": "Enter the 6-digit code."})


class NameChangeCreateSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=60)
    last_name = serializers.CharField(max_length=60)
    note = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")

    def validate(self, data):
        data = {k: v.strip() for k, v in data.items()}
        if not data["first_name"] or not data["last_name"]:
            raise serializers.ValidationError({"first_name": "Enter your first and last name."})
        return data


class NameChangeSerializer(serializers.ModelSerializer):
    class Meta:
        model = NameChange
        fields = ["id", "first_name", "last_name", "note", "status", "reason", "created_at", "decided_at"]


class NameChangeReviewSerializer(NameChangeSerializer):
    user_name = serializers.CharField(source="user.display_name", read_only=True)
    current_first_name = serializers.CharField(source="user.first_name", read_only=True)
    current_last_name = serializers.CharField(source="user.last_name", read_only=True)

    class Meta(NameChangeSerializer.Meta):
        fields = NameChangeSerializer.Meta.fields + ["user_name", "current_first_name", "current_last_name"]


class WardChangeCreateSerializer(serializers.Serializer):
    ward = serializers.PrimaryKeyRelatedField(queryset=Ward.objects.filter(is_active=True))
    gathering_place = serializers.PrimaryKeyRelatedField(queryset=GatheringPlace.objects.filter(is_active=True))

    def validate(self, data):
        if not data["gathering_place"].stakes.filter(pk=data["ward"].stake_id).exists():
            raise serializers.ValidationError({"gathering_place": "Choose a gathering place that serves the selected ward."})
        return data


class WardChangeSerializer(serializers.ModelSerializer):
    ward = serializers.CharField(source="target_ward.name", read_only=True)
    stake = serializers.CharField(source="target_ward.stake.name", read_only=True)
    gathering_place = serializers.CharField(source="target_gathering_place.name", read_only=True)

    class Meta:
        model = WardChange
        fields = ["id", "ward", "stake", "gathering_place", "status", "reason", "created_at"]


class WardChangeReviewSerializer(WardChangeSerializer):
    user_name = serializers.CharField(source="user.display_name", read_only=True)
    current_ward = serializers.CharField(source="user.ward.name", read_only=True)
    current_stake = serializers.CharField(source="user.ward.stake.name", read_only=True)

    class Meta(WardChangeSerializer.Meta):
        fields = WardChangeSerializer.Meta.fields + ["user_name", "current_ward", "current_stake"]


class MemberConversionSerializer(serializers.ModelSerializer):
    ward = serializers.CharField(source="target_ward.name", read_only=True)
    stake = serializers.CharField(source="target_ward.stake.name", read_only=True)
    gathering_place = serializers.CharField(source="target_gathering_place.name", read_only=True)

    class Meta:
        model = MemberConversion
        fields = ["id", "ward", "stake", "gathering_place", "status", "reason", "created_at"]


class MemberConversionReviewSerializer(MemberConversionSerializer):
    user_name = serializers.CharField(source="user.display_name", read_only=True)
    current_gathering_place = serializers.CharField(source="user.home_gathering_place.name", read_only=True)

    class Meta(MemberConversionSerializer.Meta):
        fields = MemberConversionSerializer.Meta.fields + ["user_name", "current_gathering_place"]
