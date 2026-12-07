from django.db import connection
from django.http import JsonResponse
from django.conf import settings
from django.core.cache import cache


def health(request):
    """Public dependency check used by the pilot uptime monitor and Docker."""
    try:
        with connection.cursor() as c:
            c.execute("SELECT 1")
        if settings.REDIS_URL:
            cache.set("healthcheck", "ok", timeout=5)
            if cache.get("healthcheck") != "ok":
                raise RuntimeError("Cache health check failed")
    except Exception:
        return JsonResponse({"ok": False}, status=503)
    return JsonResponse({"ok": True})
