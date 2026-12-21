"""Mingle Bible API settings. All secrets and per-environment values come from env vars."""
import os
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or ("dev-insecure-key-for-local-development-only" if DEBUG else None)
if not SECRET_KEY:
    raise RuntimeError("DJANGO_SECRET_KEY must be set when DJANGO_DEBUG is not 1")
ALLOWED_HOSTS = os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")

INSTALLED_APPS = [
    "unfold",  # admin theme; must load before django.contrib.admin (decision 065)
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "org",
    "accounts",
    "moderation",
    "events",
    "community",
    "notifications",
    "learning",
    "messaging",
    "faith",
    "growth",
    "sms_access",
    "assist",
    "scriptures",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# Postgres when POSTGRES_DB is set (docker / staging / prod), SQLite for quick local runs.
if os.environ.get("POSTGRES_DB"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.environ["POSTGRES_DB"],
            "USER": os.environ.get("POSTGRES_USER", "postgres"),
            "PASSWORD": os.environ.get("POSTGRES_PASSWORD", ""),
            "HOST": os.environ.get("POSTGRES_HOST", "localhost"),
            "PORT": os.environ.get("POSTGRES_PORT", "5432"),
        }
    }
else:
    DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": BASE_DIR / "db.sqlite3"}}

AUTH_USER_MODEL = "accounts.User"

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Africa/Accra"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [BASE_DIR / "static"]
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"
PRIVATE_MEDIA_ROOT = BASE_DIR / "private"  # hand-in files; not served by Caddy, only through the API

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework_simplejwt.authentication.JWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.ScopedRateThrottle"],
    "DEFAULT_THROTTLE_RATES": {"otp": "30/hour", "feedback": "20/day", "upload": "120/hour"},  # per IP; per-phone limit lives in accounts/otp.py
    "NUM_PROXIES": 1,  # Caddy is the single trusted proxy in the pilot stack.
}

REDIS_URL = os.environ.get("REDIS_URL", "")
CACHES = {
    "default": {
        "BACKEND": (
            "django.core.cache.backends.redis.RedisCache" if REDIS_URL
            else "django.core.cache.backends.locmem.LocMemCache"
        ),
        "LOCATION": REDIS_URL or "mingle-bible-local",
    }
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=30),
    "ROTATE_REFRESH_TOKENS": True,
}

# Used to build share links (WhatsApp etc.)
FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:3000").rstrip("/")
CSRF_TRUSTED_ORIGINS = [FRONTEND_URL]  # Django admin login behind the proxy

# Web push (VAPID). Generate once with `.venv/Scripts/vapid --gen --applicationServerKey`:
# VAPID_PRIVATE_KEY = path to private_key.pem, VAPID_PUBLIC_KEY = the printed application server key. Empty = push off.
VAPID_PUBLIC_KEY = os.environ.get("VAPID_PUBLIC_KEY", "")

# Calls: our coturn relay (deploy/turnserver.conf). Empty = STUN only (calls fail on many mobile networks).
TURN_HOST = os.environ.get("TURN_HOST", "")
TURN_SECRET = os.environ.get("TURN_SECRET", "")
VAPID_PRIVATE_KEY = os.environ.get("VAPID_PRIVATE_KEY", "")
VAPID_SUBJECT = os.environ.get("VAPID_SUBJECT", "mailto:admin@example.com")

# OTP (see accounts/otp.py). Use "email" for pilot email codes or "sms" for configured mNotify delivery.
OTP_CHANNEL = os.environ.get("OTP_CHANNEL", "sms")

# Outgoing email (e.g. Brevo SMTP relay: smtp-relay.brevo.com, port 587, SMTP login and key from Brevo).
# No EMAIL_HOST = emails are printed to the server log.
EMAIL_HOST = os.environ.get("EMAIL_HOST", "")
EMAIL_BACKEND = "django.core.mail.backends." + ("smtp.EmailBackend" if EMAIL_HOST else "console.EmailBackend")
EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = True
EMAIL_TIMEOUT = 10
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "Mingle Bible <no-reply@example.com>")

OTP_TTL_SECONDS = 300
OTP_MAX_ATTEMPTS = 5
OTP_MAX_SENDS_PER_HOUR = 5
# Pilot testing only: show login codes on screen instead of sending them (never for staff). Anyone who knows a phone can sign in as it.
OTP_SHOW_CODE = os.environ.get("OTP_SHOW_CODE", "0") == "1"
# Google sign-in: a Web OAuth client ID from Google Cloud. Empty = the Google button is hidden.
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")

# Outgoing SMS via mNotify BMS. Blank credentials disable delivery (except debug logging).
MNOTIFY_API_KEY = os.environ.get("MNOTIFY_API_KEY", "")
MNOTIFY_SMS_SENDER = os.environ.get("MNOTIFY_SMS_SENDER", "")

# eSMS Africa two-way SMS is separate from mNotify outbound delivery.
ESMS_API_KEY = os.environ.get("ESMS_API_KEY", "")
ESMS_WEBHOOK_SECRET = os.environ.get("ESMS_WEBHOOK_SECRET", "")
ESMS_TWO_WAY_SERVICE_ID = os.environ.get("ESMS_TWO_WAY_SERVICE_ID", "")
ESMS_KEYWORD = os.environ.get("ESMS_KEYWORD", "MINGLEBIBLE").upper()

# mNotify shared USSD callback. Leave the token empty to keep the endpoint disabled.
USSD_CALLBACK_TOKEN = os.environ.get("USSD_CALLBACK_TOKEN", "")
USSD_SERVICE_CODE = os.environ.get("USSD_SERVICE_CODE", "")

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = True
    SECURE_REDIRECT_EXEMPT = [r"^api/health/$"]  # container health checks call plain http
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = 31536000

# Unfold's login form has no hidden "next" field, so a direct visit to /admin/login/ would land on Django's default.
LOGIN_REDIRECT_URL = "/admin/"

# Admin theme (django-unfold). Sidebar, dashboard and badges live in config/admin_ui.py.
UNFOLD = {
    "SITE_TITLE": "Mingle Bible admin",
    "SITE_HEADER": "Mingle Bible",
    "SITE_SUBHEADER": "Admin",
    "SITE_URL": "/",
    "SITE_LOGO": {"light": "config.admin_ui.logo_light", "dark": "config.admin_ui.logo_dark"},
    "SITE_SYMBOL": "volunteer_activism",
    "SITE_FAVICONS": "config.admin_ui.favicons",
    "SHOW_VIEW_ON_SITE": False,
    "ENVIRONMENT": "config.admin_ui.environment",
    "DASHBOARD_CALLBACK": "config.admin_ui.dashboard",
    "STYLES": ["config.admin_ui.styles"],
    # Brand navy (08-Brand-Guidelines); 600 is the button/active colour, 400-500 serve dark mode.
    "COLORS": {
        "primary": {
            "50": "#f0f4fb", "100": "#e0e7f7", "200": "#c0cdee", "300": "#8ea3d9", "400": "#6a86d2",
            "500": "#3f5fb3", "600": "#0a2463", "700": "#081d50", "800": "#061640", "900": "#04102f",
            "950": "#020a1f",
        },
    },
    "SIDEBAR": {"show_search": True, "show_all_applications": False, "navigation": "config.admin_ui.navigation"},
    "COMMAND": {"search_models": True},
}

# AI study helper (Claude). Leave the key empty to keep the helper switched off.
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")
AI_MODEL = os.environ.get("AI_MODEL", "claude-opus-5-5")
AI_DAILY_LIMIT = int(os.environ.get("AI_DAILY_LIMIT", "10"))
