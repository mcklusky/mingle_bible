"""Outgoing SMS through mNotify's quick SMS API."""
import logging

import requests
from django.conf import settings

log = logging.getLogger(__name__)

MNOTIFY_URL = "https://api.mnotify.com/api/sms/quick"


class SMSDeliveryError(Exception):
    """The provider could not accept the message."""


def _recipient(phone: str) -> str:
    # mNotify's quick SMS endpoint documents local Ghana numbers.
    if phone.startswith("+233"):
        return "0" + phone[4:]
    return phone.lstrip("+")


def send_sms(phone: str, text: str, *, otp: bool = False) -> bool:
    """Send one SMS. False means SMS is not configured (dev logs still show local OTPs)."""
    api_key = settings.MNOTIFY_API_KEY
    sender = settings.MNOTIFY_SMS_SENDER
    if not api_key or not sender:
        if settings.DEBUG:
            log.warning("SMS not configured; local message to %s: %s", phone, text)
        return False
    if len(sender) > 11:
        raise SMSDeliveryError("The configured SMS sender ID must be 11 characters or fewer.")

    payload = {
        "recipient": [_recipient(phone)],
        "sender": sender,
        "message": text,
        "is_schedule": False,
        "schedule_date": "",
    }
    if otp:
        payload["sms_type"] = "otp"

    try:
        response = requests.post(
            MNOTIFY_URL,
            params={"key": api_key},
            json=payload,
            timeout=10,
        )
        response.raise_for_status()
        result = response.json()
    except (requests.RequestException, ValueError) as exc:
        log.warning("mNotify SMS request failed (%s).", type(exc).__name__)
        raise SMSDeliveryError("The SMS provider did not accept the message.") from None

    if not isinstance(result, dict):
        log.warning("mNotify returned an unexpected SMS response.")
        raise SMSDeliveryError("The SMS provider returned an unexpected response.")
    summary = result.get("summary")
    summary = summary if isinstance(summary, dict) else {}
    rejected = summary.get("total_rejected", 0)
    try:
        rejected = int(rejected)
    except (TypeError, ValueError):
        rejected = 0
    if result.get("status") != "success" or str(result.get("code")) != "2000" or rejected:
        log.warning("mNotify rejected SMS (code=%s).", result.get("code", "unknown"))
        raise SMSDeliveryError("The SMS provider did not accept the message.")
    return True
