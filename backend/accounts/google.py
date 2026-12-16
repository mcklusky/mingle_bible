"""Google sign-in: check a Google ID token with Google's tokeninfo endpoint (no extra library)."""
import requests
from django.conf import settings

ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


class GoogleError(Exception):
    pass


def verified_email(credential: str) -> str:
    """Return the Google account's verified email, or raise GoogleError."""
    if not settings.GOOGLE_CLIENT_ID:
        raise GoogleError("Google sign-in is not turned on.")
    try:
        r = requests.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": credential}, timeout=10)
    except requests.RequestException as e:
        raise GoogleError("Couldn't reach Google. Please try again.") from e
    info = r.json() if r.ok else {}
    # tokeninfo already checks the signature and expiry; we check it was issued for this app.
    if info.get("aud") != settings.GOOGLE_CLIENT_ID or info.get("iss") not in ISSUERS:
        raise GoogleError("That Google sign-in didn't work. Please try again.")
    if info.get("email_verified") not in ("true", True) or not info.get("email"):
        raise GoogleError("Your Google email isn't verified.")
    return info["email"].strip().lower()
