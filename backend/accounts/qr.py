"""Personal QR credential: a random token with no personal data in it.

The QR payload is "mb1.<token>". The prefix lets the scanner reject QR codes that are not ours
before calling the API, and the "1" lets the format change later.
"""
import secrets

from .models import User

PREFIX = "mb1."
ELIGIBLE = (User.Status.ACTIVE, User.Status.LIMITED)


def _new_token():
    return secrets.token_urlsafe(24)  # 192 bits


def payload(user):
    """The user's QR payload, creating the token on first use."""
    if not user.qr_token:
        # Conditional update: two first-time requests at once still agree on one token.
        User.objects.filter(pk=user.pk, qr_token__isnull=True).update(qr_token=_new_token())
        user.refresh_from_db(fields=["qr_token"])
    return PREFIX + user.qr_token


def regenerate(user):
    """Issue a new token; the old QR stops working immediately."""
    user.qr_token = _new_token()
    user.save(update_fields=["qr_token", "updated_at"])
    return PREFIX + user.qr_token


def token_from_payload(raw):
    """Token from a scanned payload, or None if it isn't one of ours."""
    raw = (raw or "").strip()
    if not raw.startswith(PREFIX) or not 20 <= len(raw) - len(PREFIX) <= 64:
        return None
    return raw[len(PREFIX):]
