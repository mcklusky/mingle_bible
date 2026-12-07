from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.generics import ListAPIView
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from common.images import replace_image
from moderation.models import audit
from notifications import triggers

from . import otp, qr
from .deletion import delete_account
from .export import export_data
from .models import Interest, MemberApproval, User
from .permissions import IsOnboarded, approvable_wards
from .serializers import (
    DecisionSerializer,
    InterestSerializer,
    MeSerializer,
    OnboardingSerializer,
    PendingMemberSerializer,
    OTPRequestSerializer,
    PhoneSerializer,
    PhotoSerializer,
    VerifySerializer,
)


class OTPRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "otp"

    def post(self, request):
        s = OTPRequestSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        phone = s.validated_data["phone"]
        try:
            sent_to = otp.request_code(phone, s.validated_data.get("email"))
        except otp.NeedEmail as e:
            return Response({"email": [str(e)]}, status=e.status)
        except otp.OTPError as e:
            return Response({"detail": str(e)}, status=e.status)
        return Response({"phone": phone, "sent_to": sent_to}, status=status.HTTP_202_ACCEPTED)


class OTPVerifyView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "otp"

    def post(self, request):
        s = VerifySerializer(data=request.data)
        s.is_valid(raise_exception=True)
        phone = s.validated_data["phone"]
        try:
            code = otp.verify_code(phone, s.validated_data["code"])
        except otp.OTPError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        user, created = User.objects.get_or_create(phone=phone, defaults={"email": code.email or None})
        if not user.is_active:
            return Response({"detail": "This account was deleted."}, status=status.HTTP_403_FORBIDDEN)
        refresh = RefreshToken.for_user(user)
        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "is_new": created,
            "user": MeSerializer(user).data,
        })


class MeView(APIView):
    def get(self, request):
        return Response(MeSerializer(request.user, context={"request": request}).data)

    def patch(self, request):
        s = MeSerializer(request.user, data=request.data, partial=True, context={"request": request})
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def delete(self, request):
        """Delete my account. Confirmed with a login code (request one with /api/auth/otp/request/ first)."""
        code = request.data.get("code", "")
        if not str(code).strip().isdigit():
            return Response({"code": ["Enter the 6-digit code."]}, status=status.HTTP_400_BAD_REQUEST)
        try:
            otp.verify_code(request.user.phone, str(code))
        except otp.OTPError as e:
            return Response({"code": [str(e)]}, status=status.HTTP_400_BAD_REQUEST)
        audit(request, "account_deleted", request.user)
        delete_account(request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MePhoneView(APIView):
    """POST {phone}: send a code for the new number. POST {phone, code}: switch to it."""

    throttle_scope = "otp"

    def post(self, request):
        s = (VerifySerializer if "code" in request.data else PhoneSerializer)(data=request.data)
        s.is_valid(raise_exception=True)
        phone, user = s.validated_data["phone"], request.user
        if phone == user.phone:
            return Response({"phone": ["This is already your number."]}, status=status.HTTP_400_BAD_REQUEST)
        try:
            if "code" not in s.validated_data:
                return Response({"phone": phone, "sent_to": otp.request_phone_change(user, phone)}, status=status.HTTP_202_ACCEPTED)
            otp.verify_code(phone, s.validated_data["code"])
        except otp.NeedPhone as e:
            return Response({"phone": [str(e)]}, status=e.status)
        except otp.OTPError as e:
            return Response({"code" if "code" in s.validated_data else "detail": [str(e)]}, status=status.HTTP_400_BAD_REQUEST)
        old = user.phone
        try:
            with transaction.atomic():
                user.phone = phone
                user.save(update_fields=["phone", "updated_at"])
        except IntegrityError:
            return Response({"phone": ["This phone number is already used by another account."]}, status=status.HTTP_400_BAD_REQUEST)
        audit(request, "phone_changed", user, old=old, new=phone)
        return Response(MeSerializer(user, context={"request": request}).data)


class MeExportView(APIView):
    """GET: all my data as a JSON file."""

    def get(self, request):
        audit(request, "data_exported", request.user)
        response = Response(export_data(request.user))
        response["Content-Disposition"] = f'attachment; filename="mingle-bible-my-data-{timezone.localdate()}.json"'
        return response


class MePhotoView(APIView):
    parser_classes = [MultiPartParser]

    def put(self, request):
        s = PhotoSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        replace_image(request.user, "photo", s.validated_data["photo"])
        return Response(MeSerializer(request.user, context={"request": request}).data)


class QRAccess(IsOnboarded):
    message = "Your QR code is available once your account is active."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.status in qr.ELIGIBLE


class MeQRView(APIView):
    """GET: my QR payload (created on first use). POST: replace it; the old code stops working."""

    permission_classes = [QRAccess]

    def get(self, request):
        return Response({"payload": qr.payload(request.user)})

    def post(self, request):
        new = qr.regenerate(request.user)
        audit(request, "qr_regenerated", request.user)  # never log the token itself
        return Response({"payload": new}, status=status.HTTP_201_CREATED)


class OnboardingView(APIView):
    def post(self, request):
        if request.user.membership_type:
            return Response({"detail": "You have already finished sign-up."}, status=status.HTTP_409_CONFLICT)
        s = OnboardingSerializer(data=request.data, context={"request": request})
        s.is_valid(raise_exception=True)
        user = s.save(request.user)
        return Response(MeSerializer(user, context={"request": request}).data)


class InterestList(ListAPIView):
    serializer_class = InterestSerializer
    queryset = Interest.objects.all()


def pending_members_for(leader):
    # shortcut: any past rejection removes someone from the queue; add re-application when the product decides how.
    return (
        User.objects.filter(
            membership_type=User.Membership.MEMBER,
            status=User.Status.PENDING,
            ward__in=approvable_wards(leader),
        )
        .exclude(approvals__decision=MemberApproval.Decision.REJECTED)
        .select_related("ward__stake")
        .order_by("created_at")
    )


class ApprovalQueue(ListAPIView):
    serializer_class = PendingMemberSerializer

    def get_queryset(self):
        return pending_members_for(self.request.user)


class ApprovalDecision(APIView):
    def post(self, request, user_id):
        s = DecisionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        decision, reason = s.validated_data["decision"], s.validated_data["reason"].strip()
        with transaction.atomic():
            # 404 (not 403) outside the leader's scope, so other wards' members are not revealed.
            member = get_object_or_404(pending_members_for(request.user).select_for_update(of=("self",)), pk=user_id)
            MemberApproval.objects.create(user=member, reviewer=request.user, decision=decision, reason=reason)
            if decision == MemberApproval.Decision.APPROVED:
                member.status = User.Status.ACTIVE
                member.save(update_fields=["status", "updated_at"])
            audit(request, f"member_{decision}", member, reason=reason, ward=str(member.ward_id))
            triggers.member_decided(member, decision == MemberApproval.Decision.APPROVED, reason)
        return Response({"id": str(member.pk), "status": member.status, "decision": decision})
