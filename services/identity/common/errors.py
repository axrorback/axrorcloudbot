"""One error envelope for the whole API, identical to the Go service's."""

import logging

from django.core.exceptions import PermissionDenied
from django.http import Http404, JsonResponse
from redis.exceptions import RedisError
from rest_framework import status
from rest_framework.exceptions import (
    APIException,
    AuthenticationFailed,
    NotAuthenticated,
    NotFound,
    Throttled,
    ValidationError,
)
from rest_framework.exceptions import PermissionDenied as DRFPermissionDenied
from rest_framework.response import Response

logger = logging.getLogger(__name__)


class AccountBlocked(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_code = "account_blocked"
    default_detail = "This account is blocked."


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"
    default_detail = "The request conflicts with the current state."


class DependencyUnavailable(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_code = "dependency_unavailable"
    default_detail = "A required service is temporarily unavailable."


_GENERIC_CODES = {
    400: "invalid_request",
    401: "unauthenticated",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    415: "unsupported_media_type",
    429: "rate_limited",
}


def envelope(code: str, message: str, request, fields: dict | None = None) -> dict:
    error = {"code": code, "message": message, "request_id": getattr(request, "id", "")}
    if fields:
        error["fields"] = fields
    return {"error": error}


def _flatten(detail, prefix="") -> dict[str, str]:
    if isinstance(detail, dict):
        out: dict[str, str] = {}
        for key, value in detail.items():
            name = key if not prefix else f"{prefix}.{key}"
            out.update(_flatten(value, "" if key == "non_field_errors" else name))
        return out
    if isinstance(detail, list):
        if detail and isinstance(detail[0], dict):
            out = {}
            for index, item in enumerate(detail):
                out.update(_flatten(item, f"{prefix}.{index}"))
            return out
        return {prefix or "detail": " ".join(str(item) for item in detail)}
    return {prefix or "detail": str(detail)}


def exception_handler(exc, context):
    request = context.get("request")
    if isinstance(exc, Http404):
        exc = NotFound()
    elif isinstance(exc, PermissionDenied):
        exc = DRFPermissionDenied()
    elif isinstance(exc, RedisError):
        logger.error("redis is unavailable", exc_info=exc)
        exc = DependencyUnavailable()
    if not isinstance(exc, APIException):
        return None  # Django's handler500 answers and logs it

    if isinstance(exc, ValidationError):
        fields = _flatten(exc.detail)
        message = fields.get("detail", "Some fields are invalid.")
        return Response(envelope("validation_error", message, request, fields), status=422)

    generic = _GENERIC_CODES.get(exc.status_code, "error")
    code = exc.get_codes() if isinstance(exc.get_codes(), str) else generic
    known = {
        "token_expired",
        "token_revoked",
        "account_blocked",
        "invalid_credentials",
        "invalid_signature",
        "dependency_unavailable",
        "conflict",
    }
    response = Response(
        envelope(code if code in known else generic, str(exc.detail), request),
        status=exc.status_code,
    )
    if isinstance(exc, Throttled) and exc.wait is not None:
        response["Retry-After"] = str(int(exc.wait) + 1)
    if isinstance(exc, (AuthenticationFailed, NotAuthenticated)):
        response.status_code = 401
        response["WWW-Authenticate"] = "Bearer"
    return response


def not_found(request, exception=None):
    return JsonResponse(envelope("not_found", "Not found.", request), status=404)


def server_error(request):
    return JsonResponse(envelope("internal_error", "Something went wrong.", request), status=500)
