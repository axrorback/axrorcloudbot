import logging
import time

from django.db import connection
from django.http import JsonResponse

from common.redis import client

logger = logging.getLogger(__name__)
_started = time.monotonic()


def live(request):
    return JsonResponse({"status": "ok"})


def ready(request):
    """Only reachable on the internal network. Reports states, never addresses."""
    checks = {"database": _check(_database), "redis": _check(lambda: client().ping())}
    healthy = all(value == "ok" for value in checks.values())
    return JsonResponse(
        {
            "status": "ok" if healthy else "error",
            "checks": checks,
            "uptime_seconds": int(time.monotonic() - _started),
        },
        status=200 if healthy else 503,
    )


def _database():
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")


def _check(probe) -> str:
    try:
        probe()
        return "ok"
    except Exception as exc:
        logger.warning("readiness check failed", extra={"reason": type(exc).__name__})
        return "error"
