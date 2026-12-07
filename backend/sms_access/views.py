"""Signed eSMS Africa inbound SMS handler for public event lookup and registration."""
import hashlib
import hmac
import json
import logging
import re
from datetime import timedelta

import requests
from django.conf import settings
from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt

from accounts.models import User
from accounts.otp import OTPError, normalize_phone
from events import rules
from events.models import Event
from ussd import _my_public_registrations, _public_events

from .models import InboundSMSReceipt

log = logging.getLogger(__name__)
ESMS_REPLY_URL = "https://sms.esmsafrica.io/v1/two-way/messages"
DELIVERY_LEASE = timedelta(seconds=40)


def _valid_signature(raw, header, secret):
    if not header or not secret:
        return False
    expected = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(header.encode(), expected.encode())


def _event_code(event):
    return event.pk.hex[:8].upper()


def _short(text, max_chars):
    return re.sub(r"\s+", " ", str(text or "")).strip()[:max_chars]


def _event_list():
    events = _public_events()
    if not events:
        return "No upcoming free public events. Try again later."
    lines = ["Free events:"]
    for event in events[:3]:
        day = timezone.localtime(event.starts_at).strftime("%d%b")
        lines.append(f"{day} {_short(event.title, 17)} {_event_code(event)}")
    lines.append("INFO <code>, JOIN <code>, MY EVENTS.")
    return "\n".join(lines)[:480]


def _listed_event(code):
    # SMS exposes three choices, so accept only codes that appeared in that menu.
    matches = [event for event in _public_events()[:3] if _event_code(event) == code.upper()]
    return matches[0] if len(matches) == 1 else None


def _event_details(event):
    when = timezone.localtime(event.starts_at).strftime("%a %d %b, %H:%M")
    place = event.venue_name or event.gathering_place.name
    title = re.sub(r"\s+", " ", event.title).strip()
    place = re.sub(r"\s+", " ", place).strip()
    return f"{title[:60]}\n{when}\n{place[:60]}\nJOIN {_event_code(event)} to register."[:240]


def _my_registrations(phone):
    try:
        phone = normalize_phone(phone)
    except OTPError:
        return "We couldn't read this phone number. Please contact a Mingle Bible leader."
    user = User.objects.filter(phone=phone).first()
    if user is None or not user.membership_type:
        return "Sign up in the Mingle Bible app before using this option."
    registrations = _my_public_registrations(user)
    if not registrations:
        return "No upcoming public registrations."
    lines = ["My public events:"]
    for reg in registrations[:3]:
        day = timezone.localtime(reg.event.starts_at).strftime("%d%b")
        title = _short(reg.event.title, 14)
        status = {"confirmed": "In", "pending": "Pending", "waitlist": "Waitlist"}.get(reg.status, reg.status)
        lines.append(f"{day} {title} {_event_code(reg.event)} {status}")
    lines.append(f"{settings.ESMS_KEYWORD} CANCEL <code>")
    return "\n".join(lines)[:480]


def _account_status(phone):
    try:
        phone = normalize_phone(phone)
    except OTPError:
        return "We couldn't read this phone number. Please contact a Mingle Bible leader."
    user = User.objects.filter(phone=phone).first()
    if user is None or not user.membership_type:
        return "No completed sign-up found. Sign up in the Mingle Bible app."
    return {
        User.Status.PENDING: "Membership is waiting for leader approval.",
        User.Status.ACTIVE: "Your account is active.",
        User.Status.LIMITED: "Your account has limited access.",
        User.Status.SUSPENDED: "Your account is suspended. Contact your leader.",
    }.get(user.status, "Your account is unavailable. Contact your leader.")


def _message_reply(phone, command):
    text = str(command or "").strip()
    if not text or text.upper() in {"HELP", "INFO"}:
        keyword = settings.ESMS_KEYWORD
        return f"Mingle Bible: {keyword} EVENTS, INFO/JOIN <code>, MY EVENTS, STATUS, CANCEL <code>. STOP opts out."
    if text.upper() in {"EVENTS", "LIST"}:
        return _event_list()
    if text.upper() in {"MY EVENTS", "MY REGISTRATIONS"}:
        return _my_registrations(phone)
    if text.upper() in {"STATUS", "MY STATUS", "ACCOUNT"}:
        return _account_status(phone)

    info = re.fullmatch(r"INFO\s+([A-Fa-f0-9]{8})", text, flags=re.IGNORECASE)
    if info:
        event = _listed_event(info.group(1))
        if event is None:
            return "Event code not found or no longer available. Text EVENTS for the current list."
        return _event_details(event)

    cancel = re.fullmatch(r"CANCEL\s+([A-Fa-f0-9]{8})", text, flags=re.IGNORECASE)
    if cancel:
        try:
            phone = normalize_phone(phone)
        except OTPError:
            return "We couldn't read this phone number. Please contact a Mingle Bible leader."
        user = User.objects.filter(phone=phone).first()
        if user is None or not user.membership_type:
            return "Sign up in the Mingle Bible app before using this option."
        code = cancel.group(1).upper()
        registrations = [reg for reg in _my_public_registrations(user) if _event_code(reg.event) == code]
        if len(registrations) != 1:
            return "No upcoming registration found for that code. Text MY EVENTS for your list."
        try:
            rules.cancel_registration(registrations[0].event_id, user)
        except rules.RegistrationError as exc:
            return _short(str(exc), 150)
        return "Registration cancelled."

    match = re.fullmatch(r"JOIN\s+([A-Fa-f0-9]{8})", text, flags=re.IGNORECASE)
    if not match:
        return f"Text {settings.ESMS_KEYWORD} EVENTS or MY EVENTS. JOIN or CANCEL <code>. Reply STOP to opt out."
    code = match.group(1).upper()
    event = _listed_event(code)
    if event is None:
        return "Event code not found or no longer available. Text EVENTS for the current list."

    try:
        phone = normalize_phone(phone)
    except OTPError:
        return "We couldn't read this phone number. Please contact a Mingle Bible leader."
    user = User.objects.filter(phone=phone).first()
    if user is None or not user.membership_type:
        return "Sign up in the Mingle Bible app before registering by SMS."
    try:
        registration = rules.register(event.pk, user, timezone.now())
    except rules.RegistrationError as exc:
        return _short(str(exc), 150)
    return {
        "confirmed": "Registration confirmed.",
        "pending": "Registration sent for leader approval.",
        "waitlist": "Added to the event waitlist.",
    }.get(registration.status, "Registration updated.")


def _send_reply(service_id, phone, text):
    response = requests.post(
        ESMS_REPLY_URL,
        headers={"Authorization": f"Bearer {settings.ESMS_API_KEY}"},
        json={"service_id": service_id, "to": phone, "text": text},
        timeout=5,
    )
    response.raise_for_status()
    try:
        result = response.json()
    except ValueError:
        result = None
    if not isinstance(result, dict) or result.get("status") not in {"submitted", "delivered"}:
        raise requests.RequestException("eSMS did not accept the reply.")


@method_decorator(csrf_exempt, name="dispatch")
class InboundSMS(View):
    http_method_names = ["post"]

    def post(self, request):
        if not settings.ESMS_WEBHOOK_SECRET or not settings.ESMS_API_KEY or not settings.ESMS_TWO_WAY_SERVICE_ID:
            return HttpResponse(status=503)
        raw = request.body
        if len(raw) > 8192:
            return JsonResponse({"detail": "Webhook request is too large."}, status=413)
        if not _valid_signature(raw, request.headers.get("X-Webhook-Signature", ""), settings.ESMS_WEBHOOK_SECRET):
            return HttpResponse(status=401)
        try:
            payload = json.loads(raw)
        except (ValueError, TypeError):
            return JsonResponse({"detail": "Invalid JSON."}, status=400)
        if not isinstance(payload, dict):
            return JsonResponse({"detail": "Invalid webhook."}, status=400)
        if payload.get("event") != "message.inbound" or payload.get("action") or payload.get("opt_out") or payload.get("test"):
            return HttpResponse(status=204)
        if settings.ESMS_TWO_WAY_SERVICE_ID and str(payload.get("service_id")) != settings.ESMS_TWO_WAY_SERVICE_ID:
            return HttpResponse(status=204)
        if settings.ESMS_API_KEY.startswith("esms_live_") and (
            payload.get("sandbox") or request.headers.get("X-Esms-Environment") == "sandbox"
        ):
            return HttpResponse(status=204)

        provider_id = str(payload.get("id", ""))
        phone = str(payload.get("from", ""))
        command = payload.get("body_without_keyword", payload.get("text", ""))
        if not provider_id or len(provider_id) > 100 or not phone or len(phone) > 32 or not isinstance(command, str):
            return JsonResponse({"detail": "Missing webhook fields."}, status=400)
        service_id = payload.get("service_id")
        if not service_id or len(command) > 500:
            return JsonResponse({"detail": "Invalid webhook fields."}, status=400)

        now = timezone.now()
        with transaction.atomic():
            receipt, _ = InboundSMSReceipt.objects.get_or_create(provider_id=provider_id)
            receipt = InboundSMSReceipt.objects.select_for_update().get(pk=receipt.pk)
            if receipt.sent_at:
                return HttpResponse(status=204)
            if receipt.delivery_started_at and receipt.delivery_started_at > now - DELIVERY_LEASE:
                return HttpResponse(status=204)
            if not receipt.reply_text:
                receipt.reply_text = _message_reply(phone, command)[:480]
            receipt.delivery_started_at = now
            receipt.save(update_fields=["reply_text", "delivery_started_at"])

        try:
            _send_reply(service_id, phone, receipt.reply_text)
        except requests.RequestException as exc:
            log.warning("eSMS reply failed (%s).", type(exc).__name__)
            InboundSMSReceipt.objects.filter(pk=receipt.pk, sent_at__isnull=True).update(delivery_started_at=None)
            return HttpResponse(status=503)
        InboundSMSReceipt.objects.filter(pk=receipt.pk).update(sent_at=timezone.now(), delivery_started_at=None)
        return HttpResponse(status=204)
