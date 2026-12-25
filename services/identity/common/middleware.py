import contextvars
import ipaddress
import logging
import re
import time
import uuid

logger = logging.getLogger("http")
request_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="")
_VALID_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def _client_ip(request) -> str:
    # nginx overwrites X-Real-IP, so a client cannot choose this value.
    for candidate in (request.headers.get("X-Real-IP"), request.META.get("REMOTE_ADDR")):
        try:
            return str(ipaddress.ip_address((candidate or "").strip()))
        except ValueError:
            continue
    return ""


class RequestContextMiddleware:
    """Adds a request ID and the client IP, and writes one access log line."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        incoming = request.headers.get("X-Request-ID", "")
        request.id = incoming if _VALID_ID.match(incoming) else uuid.uuid4().hex
        request.client_ip = _client_ip(request)
        token = request_id_var.set(request.id)
        started = time.perf_counter()
        try:
            response = self.get_response(request)
            response["X-Request-ID"] = request.id
            response.setdefault("Cache-Control", "no-store")
            if request.path not in ("/healthz", "/readyz"):
                logger.info(
                    "request",
                    extra={
                        "method": request.method,
                        "path": request.path,
                        "status": response.status_code,
                        "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                        "ip": request.client_ip,
                    },
                )
            return response
        finally:
            request_id_var.reset(token)
