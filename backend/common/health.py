from django.db import connection
from django.http import JsonResponse


def health(request):
    """GET /api/health/ for uptime monitors: 200 when the database answers, 503 otherwise."""
    try:
        with connection.cursor() as c:
            c.execute("SELECT 1")
    except Exception:
        return JsonResponse({"ok": False}, status=503)
    return JsonResponse({"ok": True})
