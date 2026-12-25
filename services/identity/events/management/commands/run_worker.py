import logging
import signal
import threading
import time
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import close_old_connections
from django.utils import timezone

from accounts.models import Session
from common.redis import client
from events import outbox

logger = logging.getLogger("worker")

POLL_SECONDS = 2
CLEANUP_SECONDS = 3600
SESSION_KEEP = timedelta(days=7)


def delete_old_sessions() -> int:
    deleted, _ = Session.objects.filter(expires_at__lt=timezone.now() - SESSION_KEEP).delete()
    return deleted


class Command(BaseCommand):
    help = "Relays audit events to Redis and removes expired sessions."

    def handle(self, *args, **options):
        stop = threading.Event()
        for sig in (signal.SIGTERM, signal.SIGINT):
            signal.signal(sig, lambda *_: stop.set())
        logger.info("worker started")
        next_cleanup = 0.0
        while not stop.is_set():
            try:
                while outbox.relay():
                    pass
                if time.monotonic() >= next_cleanup:
                    deleted = delete_old_sessions()
                    logger.info("expired sessions removed", extra={"count": deleted})
                    next_cleanup = time.monotonic() + CLEANUP_SECONDS
                client().set("health:identity-worker", int(time.time()), ex=60)
            except Exception:
                logger.exception("worker iteration failed")
            finally:
                close_old_connections()
            stop.wait(POLL_SECONDS)
        logger.info("worker stopped")
