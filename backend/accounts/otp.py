import hashlib
import hmac
import logging
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.template.loader import render_to_string
from django.utils import timezone

from common.sms import SMSDeliveryError, send_sms

from .models import OTPCode, User

log = logging.getLogger(__name__)


class OTPError(Exception):
    status = 429


class NeedEmail(OTPError):
    """Email channel: the caller must (re)enter an email; shown on the email field."""

    status = 400


class NeedPhone(OTPError):
    """Phone change refused; shown on the phone field."""

    status = 400


class SendFailed(OTPError):
    status = 503


def mask_email(email: str) -> str:
    name, _, domain = email.partition("@")
    return f"{name[:1]}***@{domain}"


def _email_for(phone: str, email: str | None) -> str:
    """Where the code goes. An existing account only ever gets it at its own stored email."""
    user = User.objects.filter(phone=phone).first()
    if user:
        if not user.email:
            raise NeedEmail("This account has no email saved. Ask a leader to add one, then try again.")
        return user.email
    if not email:
        raise NeedEmail("Enter your email to get your code.")
    if User.objects.filter(email__iexact=email).exists():
        raise NeedEmail("This email is already used by another account.")
    return email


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


def request_code(phone: str, email: str | None = None, *, include_debug_code: bool = False):
    """Send a login code; returns where it went (phone, or masked email)."""
    dest = _email_for(phone, email) if settings.OTP_CHANNEL == "email" else ""
    show = settings.OTP_SHOW_CODE and not User.objects.filter(phone=phone, is_staff=True).exists()
    return _send(phone, dest, include_debug_code=include_debug_code, show_code=show)


def request_phone_change(user, new_phone: str) -> str:
    """Code for moving user to new_phone: by SMS to the new phone, or (email channel) to the user's own email."""
    if User.objects.filter(phone=new_phone).exists():
        raise NeedPhone("This phone number is already used by another account.")
    if settings.OTP_CHANNEL == "email" and not user.email:
        raise NeedPhone("Add an email to your profile first.")
    return _send(new_phone, user.email if settings.OTP_CHANNEL == "email" else "")


def email_change_key(user, which: str) -> str:
    """OTP key for an email-change code: "n"/"o" + the phone digits. Never collides with an E.164 login key ("+...")."""
    return which + user.phone.lstrip("+")


def request_email_change(user, new_email: str) -> dict:
    """Codes for moving user to new_email: one to the new address (it works), one to the current address (owner agrees)."""
    if User.objects.filter(email__iexact=new_email).exclude(pk=user.pk).exists():
        raise NeedEmail("This email is already used by another account.")
    sent = {"sent_to": _send(email_change_key(user, "n"), new_email), "old_sent_to": None}
    if user.email:
        sent["old_sent_to"] = _send(
            email_change_key(user, "o"), user.email,
            note=f"Someone asked to change your Mingle Bible email to {mask_email(new_email)}. "
                 "Only use this code if it was you. If it wasn't, tell a leader.",
        )
    return sent


def verify_email_change(user, new_email: str, code: str, old_code: str | None):
    """Both codes must match, and each must have gone to the right address."""
    rec = verify_code(email_change_key(user, "n"), code)
    if rec.email.lower() != new_email.lower():
        raise OTPError("That code was for a different email. Request a new one.")
    if user.email:
        if not old_code:
            raise NeedEmail(f"Enter the code sent to {mask_email(user.email)}.")
        old = verify_code(email_change_key(user, "o"), old_code)
        if old.email.lower() != user.email.lower():
            raise OTPError("That code was for a different email. Request a new one.")


def _send(phone: str, dest: str, *, include_debug_code: bool = False, note: str = "", show_code: bool = False):
    now = timezone.now()
    recent = OTPCode.objects.filter(phone=phone, created_at__gte=now - timedelta(hours=1)).count()
    local_delivery = settings.DEBUG and (
        (not dest and not settings.MNOTIFY_API_KEY and not settings.MNOTIFY_SMS_SENDER)
        or (bool(dest) and not settings.EMAIL_HOST)
    )
    if recent >= settings.OTP_MAX_SENDS_PER_HOUR and not local_delivery:
        raise OTPError("Too many codes requested. Try again later.")
    code = f"{secrets.randbelow(10**6):06d}"
    OTPCode.objects.create(
        phone=phone, email=dest, code_hash=_hash(phone, code), expires_at=now + timedelta(seconds=settings.OTP_TTL_SECONDS)
    )
    if show_code:  # shortcut: pilot-only on-screen code, nothing is sent; turn OTP_SHOW_CODE off once email delivery works
        return (mask_email(dest) if dest else phone), code
    text = f"Your Mingle Bible code is {code}. It expires in 5 minutes."
    if not dest:
        try:
            sent = send_sms(phone, text, otp=True)
        except SMSDeliveryError:
            raise SendFailed("We couldn't send the text message. Try again in a minute.") from None
        if not sent and not settings.DEBUG:
            raise SendFailed("Text message delivery is not configured. Try again later.")
        return (phone, code) if include_debug_code and local_delivery else phone
    try:
        send_mail("Your Mingle Bible code", text + "\n\n" + (note or "If you didn't ask for it, ignore this email."), None, [dest],
                  html_message=render_to_string("email/otp.html", {"code": code, "note": note}))
    except Exception:
        log.exception("OTP email to %s failed", mask_email(dest))
        raise SendFailed("We couldn't send the email. Try again in a minute.")
    sent_to = mask_email(dest)
    return (sent_to, code) if include_debug_code and local_delivery else sent_to


def verify_code(phone: str, code: str) -> OTPCode:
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
    return otp
