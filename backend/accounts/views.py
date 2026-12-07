from urllib.parse import urlsplit

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.generics import ListAPIView
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView

from common.images import replace_image
from moderation.models import audit
from notifications import triggers

from . import otp, qr
from .deletion import delete_account
from .export import export_data
from .models import Interest, MemberApproval, MemberConversion, User, WardChange
from .permissions import IsOnboarded, approvable_wards
from .serializers import (
    DecisionSerializer,
    InterestSerializer,
    MemberConversionReviewSerializer,
    MemberConversionSerializer,
    MeSerializer,
    OnboardingSerializer,
    PendingMemberSerializer,
    OTPRequestSerializer,
    PhoneSerializer,
    PhotoSerializer,
    VerifySerializer,
    WardChangeCreateSerializer,
    WardChangeReviewSerializer,
    WardChangeSerializer,
)


REFRESH_COOKIE = "mb_refresh"


def _same_app_origin(request):
    origin = request.headers.get("Origin", "")
    if not origin:  # non-browser API clients do not send Origin
        return True
    parsed = urlsplit(origin)
    expected = urlsplit(settings.FRONTEND_URL)
    return bool(origin and (parsed.scheme, parsed.netloc) == (expected.scheme, expected.netloc))


def _set_refresh_cookie(response, request, token):
    lifetime = settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        max_age=int(lifetime),
        httponly=True,
        secure=request.is_secure(),
        samesite="Lax",
        path="/api/auth/",
    )


class CookieTokenRefreshView(TokenRefreshView):
    """Refresh from an HttpOnly cookie, accepting a body token once for session migration."""

    permission_classes = [AllowAny]

    def post(self, request, *args, **kwargs):
        if not _same_app_origin(request):
            return Response({"detail": "Invalid request origin."}, status=status.HTTP_403_FORBIDDEN)
        refresh = request.COOKIES.get(REFRESH_COOKIE) or request.data.get("refresh")
        if not refresh:
            return Response({"detail": "Token is invalid or expired."}, status=status.HTTP_401_UNAUTHORIZED)
        serializer = self.get_serializer(data={"refresh": refresh})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        rotated = data.pop("refresh", refresh)
        response = Response(data, status=status.HTTP_200_OK)
        _set_refresh_cookie(response, request, rotated)
        return response


class LogoutView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        if not _same_app_origin(request):
            return Response({"detail": "Invalid request origin."}, status=status.HTTP_403_FORBIDDEN)
        response = Response(status=status.HTTP_204_NO_CONTENT)
        response.delete_cookie(REFRESH_COOKIE, path="/api/auth/", samesite="Lax")
        return response


class OTPRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "otp"

    def post(self, request):
        s = OTPRequestSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        phone = s.validated_data["phone"]
        try:
            result = otp.request_code(phone, s.validated_data.get("email"), include_debug_code=settings.DEBUG)
        except otp.NeedEmail as e:
            return Response({"email": [str(e)]}, status=e.status)
        except otp.OTPError as e:
            return Response({"detail": str(e)}, status=e.status)
        if isinstance(result, tuple):
            sent_to, debug_code = result
            return Response({"phone": phone, "sent_to": sent_to, "debug_code": debug_code}, status=status.HTTP_202_ACCEPTED)
        return Response({"phone": phone, "sent_to": result}, status=status.HTTP_202_ACCEPTED)


class OTPVerifyView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "otp"

    def post(self, request):
        if not _same_app_origin(request):
            return Response({"detail": "Invalid request origin."}, status=status.HTTP_403_FORBIDDEN)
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
        response = Response({
            "access": str(refresh.access_token),
            "is_new": created,
            "user": MeSerializer(user).data,
        })
        _set_refresh_cookie(response, request, str(refresh))
        return response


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
    latest_decision = MemberApproval.objects.filter(user=OuterRef("pk")).order_by("-decided_at", "-pk").values("decision")[:1]
    return (
        User.objects.filter(
            membership_type=User.Membership.MEMBER,
            status=User.Status.PENDING,
            ward__in=approvable_wards(leader),
        )
        .annotate(latest_approval_decision=Subquery(latest_decision))
        # No decision yet is NULL; a bare exclude() would drop those rows too (SQL NULL comparison).
        .filter(Q(latest_approval_decision__isnull=True) | ~Q(latest_approval_decision=MemberApproval.Decision.REJECTED))
        .select_related("ward__stake")
        .order_by("created_at")
    )


class ReapplyView(APIView):
    """A rejected member can ask their scoped leaders to review their application again."""

    def post(self, request):
        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=request.user.pk)
            latest = user.approvals.order_by("-decided_at", "-pk").first()
            if (
                user.membership_type != User.Membership.MEMBER
                or user.status != User.Status.PENDING
                or latest is None
                or latest.decision != MemberApproval.Decision.REJECTED
            ):
                return Response({"detail": "There is no rejected application to reapply for."}, status=status.HTTP_409_CONFLICT)
            MemberApproval.objects.create(user=user, decision=MemberApproval.Decision.APPLIED)
            audit(request, "membership_reapplied", user)
        return Response({"detail": "Your application was sent to your leaders for review."}, status=status.HTTP_202_ACCEPTED)


class MyWardChangeView(APIView):
    def get(self, request):
        change = WardChange.objects.filter(user=request.user).select_related(
            "target_ward__stake", "target_gathering_place"
        ).order_by("-created_at").first()
        return Response({"request": WardChangeSerializer(change).data if change else None})

    def post(self, request):
        user = request.user
        if (
            user.membership_type != User.Membership.MEMBER
            or user.status != User.Status.ACTIVE
            or not user.ward_id
            or user.roles.filter(active=True).exists()
        ):
            return Response({"detail": "Only active members can request a ward transfer."}, status=status.HTTP_403_FORBIDDEN)
        s = WardChangeCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        if s.validated_data["ward"].id == user.ward_id:
            return Response({"ward": ["Choose a different ward."]}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            locked_user = User.objects.select_for_update().get(pk=user.pk)
            target_ward = s.validated_data["ward"]
            target_place = s.validated_data["gathering_place"]
            if (
                locked_user.membership_type != User.Membership.MEMBER
                or locked_user.status != User.Status.ACTIVE
                or not locked_user.ward_id
                or locked_user.roles.filter(active=True).exists()
            ):
                return Response({"detail": "Only active members without leader roles can request a ward transfer."}, status=status.HTTP_403_FORBIDDEN)
            if target_ward.id == locked_user.ward_id:
                return Response({"ward": ["Choose a different ward."]}, status=status.HTTP_400_BAD_REQUEST)
            if (
                not target_ward.is_active
                or not target_place.is_active
                or not target_place.stakes.filter(pk=target_ward.stake_id).exists()
            ):
                return Response({"detail": "Choose an active ward and a gathering place that serves it."}, status=status.HTTP_400_BAD_REQUEST)
            if WardChange.objects.filter(user=locked_user, status=WardChange.Status.PENDING).exists():
                return Response({"detail": "You already have a transfer request waiting for review."}, status=status.HTTP_409_CONFLICT)
            change = WardChange.objects.create(
                user=locked_user,
                target_ward=target_ward,
                target_gathering_place=target_place,
            )
            audit(request, "ward_change_requested", change, target_ward=str(change.target_ward_id))
        return Response(WardChangeSerializer(change).data, status=status.HTTP_201_CREATED)

    def delete(self, request):
        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=request.user.pk)
            change = WardChange.objects.filter(user=user, status=WardChange.Status.PENDING).first()
            if change:
                audit(request, "ward_change_cancelled", change)
                change.status = WardChange.Status.CANCELLED
                change.decided_at = timezone.now()
                change.save(update_fields=["status", "decided_at", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class WardChangeQueue(APIView):
    def get(self, request):
        changes = WardChange.objects.filter(
            status=WardChange.Status.PENDING,
            target_ward__in=approvable_wards(request.user),
        ).select_related("user", "user__ward__stake", "target_ward__stake", "target_gathering_place").order_by("created_at")
        return Response(WardChangeReviewSerializer(changes, many=True).data)

    def post(self, request, change_id):
        s = DecisionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            scoped = WardChange.objects.filter(target_ward__in=approvable_wards(request.user), pk=change_id)
            initial = get_object_or_404(scoped, status=WardChange.Status.PENDING)
            user = User.objects.select_for_update().get(pk=initial.user_id)
            change = get_object_or_404(scoped.select_for_update(of=("self",)), status=WardChange.Status.PENDING)
            old_ward_id = user.ward_id
            decision = s.validated_data["decision"]
            change.reviewer = request.user
            change.reason = s.validated_data["reason"].strip()
            change.decided_at = timezone.now()
            if decision == MemberApproval.Decision.APPROVED:
                if (
                    user.membership_type != User.Membership.MEMBER
                    or user.status != User.Status.ACTIVE
                    or user.roles.filter(active=True).exists()
                    or not change.target_ward.is_active
                    or not change.target_gathering_place.is_active
                    or not change.target_gathering_place.stakes.filter(pk=change.target_ward.stake_id).exists()
                ):
                    return Response({"detail": "This transfer request is no longer eligible."}, status=status.HTTP_409_CONFLICT)
                user.ward = change.target_ward
                user.home_gathering_place = change.target_gathering_place
                user.save(update_fields=["ward", "home_gathering_place", "updated_at"])
                change.status = WardChange.Status.APPROVED
                action = "ward_change_approved"
            else:
                change.status = WardChange.Status.REJECTED
                action = "ward_change_rejected"
            change.save(update_fields=["reviewer", "reason", "decided_at", "status", "updated_at"])
            audit(request, action, change, user=str(user.pk), old_ward=str(old_ward_id or ""))
            triggers.ward_change_decided(change)
        return Response(WardChangeSerializer(change).data)


class MyMemberConversionView(APIView):
    def get(self, request):
        conversion = MemberConversion.objects.filter(user=request.user).select_related(
            "target_ward__stake", "target_gathering_place"
        ).order_by("-created_at").first()
        return Response({"request": MemberConversionSerializer(conversion).data if conversion else None})

    def post(self, request):
        user = request.user
        if user.membership_type != User.Membership.FRIEND or user.status != User.Status.LIMITED:
            return Response({"detail": "Only active friends can request member status."}, status=status.HTTP_403_FORBIDDEN)
        if user.roles.filter(active=True).exists():
            return Response({"detail": "Ask a platform administrator to coordinate this change while you hold a leader role."}, status=status.HTTP_403_FORBIDDEN)
        s = WardChangeCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            locked_user = User.objects.select_for_update().get(pk=user.pk)
            target_ward = s.validated_data["ward"]
            target_place = s.validated_data["gathering_place"]
            if (
                locked_user.membership_type != User.Membership.FRIEND
                or locked_user.status != User.Status.LIMITED
                or locked_user.roles.filter(active=True).exists()
            ):
                return Response({"detail": "Only active friends without leader roles can request member status."}, status=status.HTTP_403_FORBIDDEN)
            if (
                not target_ward.is_active
                or not target_place.is_active
                or not target_place.stakes.filter(pk=target_ward.stake_id).exists()
            ):
                return Response({"detail": "Choose an active ward and a gathering place that serves it."}, status=status.HTTP_400_BAD_REQUEST)
            if MemberConversion.objects.filter(user=locked_user, status=MemberConversion.Status.PENDING).exists():
                return Response({"detail": "You already have a conversion request waiting for review."}, status=status.HTTP_409_CONFLICT)
            conversion = MemberConversion.objects.create(
                user=locked_user, target_ward=target_ward, target_gathering_place=target_place
            )
            audit(request, "member_conversion_requested", conversion, target_ward=str(target_ward.pk))
        return Response(MemberConversionSerializer(conversion).data, status=status.HTTP_201_CREATED)

    def delete(self, request):
        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=request.user.pk)
            conversion = MemberConversion.objects.filter(user=user, status=MemberConversion.Status.PENDING).first()
            if conversion:
                conversion.status = MemberConversion.Status.CANCELLED
                conversion.decided_at = timezone.now()
                conversion.save(update_fields=["status", "decided_at", "updated_at"])
                audit(request, "member_conversion_cancelled", conversion)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MemberConversionQueue(APIView):
    def get(self, request):
        conversions = MemberConversion.objects.filter(
            status=MemberConversion.Status.PENDING,
            target_ward__in=approvable_wards(request.user),
        ).select_related("user", "user__home_gathering_place", "target_ward__stake", "target_gathering_place").order_by("created_at")
        return Response(MemberConversionReviewSerializer(conversions, many=True).data)

    def post(self, request, conversion_id):
        s = DecisionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            scoped = MemberConversion.objects.filter(target_ward__in=approvable_wards(request.user), pk=conversion_id)
            initial = get_object_or_404(scoped, status=MemberConversion.Status.PENDING)
            user = User.objects.select_for_update().get(pk=initial.user_id)
            conversion = get_object_or_404(scoped.select_for_update(of=("self",)), status=MemberConversion.Status.PENDING)
            old_place_id = user.home_gathering_place_id
            decision = s.validated_data["decision"]
            conversion.reviewer = request.user
            conversion.reason = s.validated_data["reason"].strip()
            conversion.decided_at = timezone.now()
            if decision == MemberApproval.Decision.APPROVED:
                if (
                    user.membership_type != User.Membership.FRIEND
                    or user.status != User.Status.LIMITED
                    or user.roles.filter(active=True).exists()
                    or not conversion.target_ward.is_active
                    or not conversion.target_gathering_place.is_active
                    or not conversion.target_gathering_place.stakes.filter(pk=conversion.target_ward.stake_id).exists()
                ):
                    return Response({"detail": "This conversion request is no longer eligible."}, status=status.HTTP_409_CONFLICT)
                user.membership_type = User.Membership.MEMBER
                user.ward = conversion.target_ward
                user.home_gathering_place = conversion.target_gathering_place
                user.status = User.Status.ACTIVE
                user.wants_to_learn_more = False
                user.save(update_fields=["membership_type", "ward", "home_gathering_place", "status", "wants_to_learn_more", "updated_at"])
                conversion.status = MemberConversion.Status.APPROVED
                action = "member_conversion_approved"
            else:
                conversion.status = MemberConversion.Status.REJECTED
                action = "member_conversion_rejected"
            conversion.save(update_fields=["reviewer", "reason", "decided_at", "status", "updated_at"])
            audit(request, action, conversion, user=str(user.pk), old_gathering_place=str(old_place_id or ""))
            triggers.member_conversion_decided(conversion)
        return Response(MemberConversionSerializer(conversion).data)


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
