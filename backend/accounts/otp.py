import hashlib
import hmac
import logging
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .models import OTPCode

log = logging.getLogger(__name__)


class OTPError(Exception):
    pass


def normalize_phone(raw: str) -> str:
    """Ghana-first E.164: '024 123 4567' and '233241234567' both become '+233241234567'."""
    digits = re.sub(r"\D", "", raw or "")
    if raw.strip().startswith("+"):
        phone = "+" + digits
    elif digits.startswith("233"):
        phone = "+" + digits
    elif digits.startswith("0") and len(digits) == 10:
        phone = "+233" + digits[1:]
    else:
        raise OTPError("Enter a valid phone number.")
    if not 10 <= len(phone) <= 16:
        raise OTPError("Enter a valid phone number.")
    return phone


def _hash(phone: str, code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"{phone}:{code}".encode(), hashlib.sha256).hexdigest()


def send_sms(phone: str, text: str) -> None:
    # shortcut: logs instead of sending; wire Hubtel/Arkesel/mNotify before staging.
    log.warning("SMS to %s: %s", phone, text)


def request_code(phone: str) -> None:
    now = timezone.now()
    recent = OTPCode.objects.filter(phone=phone, created_at__gte=now - timedelta(hours=1)).count()
    if recent >= settings.OTP_MAX_SENDS_PER_HOUR:
        raise OTPError("Too many codes requested. Try again later.")
    code = f"{secrets.randbelow(10**6):06d}"
    OTPCode.objects.create(
        phone=phone, code_hash=_hash(phone, code), expires_at=now + timedelta(seconds=settings.OTP_TTL_SECONDS)
    )
    send_sms(phone, f"Your Mingle Bible code is {code}. It expires in 5 minutes.")


def verify_code(phone: str, code: str) -> None:
    otp = (
        OTPCode.objects.filter(phone=phone, used_at__isnull=True, expires_at__gt=timezone.now())
        .order_by("-created_at")
        .first()
    )
    if otp is None or otp.attempts >= settings.OTP_MAX_ATTEMPTS:
        raise OTPError("Code expired. Request a new one.")
    otp.attempts += 1
    if not hmac.compare_digest(otp.code_hash, _hash(phone, code.strip())):
        otp.save(update_fields=["attempts", "updated_at"])
        raise OTPError("Wrong code.")
    otp.used_at = timezone.now()
    otp.save(update_fields=["attempts", "used_at", "updated_at"])
