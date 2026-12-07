from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from . import otp
from .models import User


class PhoneSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=32)

    def validate_phone(self, value):
        try:
            return otp.normalize_phone(value)
        except otp.OTPError as e:
            raise serializers.ValidationError(str(e))


class VerifySerializer(PhoneSerializer):
    code = serializers.RegexField(r"^\s*\d{6}\s*$")


class MeSerializer(serializers.ModelSerializer):
    roles = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "phone", "email", "first_name", "last_name", "display_name", "bio",
            "membership_type", "ward", "home_gathering_place", "status", "roles",
        ]
        read_only_fields = fields

    def get_roles(self, user):
        return list(user.roles.filter(active=True).values("role", "scope_type", "scope_id"))


class OTPRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "otp"

    def post(self, request):
        s = PhoneSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        try:
            otp.request_code(s.validated_data["phone"])
        except otp.OTPError as e:
            return Response({"detail": str(e)}, status=status.HTTP_429_TOO_MANY_REQUESTS)
        return Response({"phone": s.validated_data["phone"]}, status=status.HTTP_202_ACCEPTED)


class OTPVerifyView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "otp"

    def post(self, request):
        s = VerifySerializer(data=request.data)
        s.is_valid(raise_exception=True)
        phone = s.validated_data["phone"]
        try:
            otp.verify_code(phone, s.validated_data["code"])
        except otp.OTPError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        user, created = User.objects.get_or_create(phone=phone)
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
        return Response(MeSerializer(request.user).data)
