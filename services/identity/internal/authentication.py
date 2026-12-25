import hmac
from dataclasses import dataclass

from django.conf import settings
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import BasePermission


@dataclass(frozen=True)
class ServicePrincipal:
    name: str
    is_authenticated: bool = True
    pk: None = None


class InternalAuthentication(BaseAuthentication):
    def authenticate(self, request):
        name = request.headers.get("X-Service-Name", "")
        header = get_authorization_header(request).split()
        token = header[1] if len(header) == 2 and header[0].lower() == b"bearer" else b""
        expected = settings.INTERNAL_TOKENS.get(name, "")
        if not expected or not hmac.compare_digest(expected.encode(), token):
            raise AuthenticationFailed("Unknown service.")
        return ServicePrincipal(name), None

    def authenticate_header(self, request):
        return "Bearer"


class ServiceAllowed(BasePermission):
    """Every internal view lists its callers in allowed_services."""

    def has_permission(self, request, view):
        principal = request.user
        return isinstance(principal, ServicePrincipal) and principal.name in view.allowed_services
