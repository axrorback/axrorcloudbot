from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import BasePermission

from accounts import tokens
from accounts.models import User
from common.errors import AccountBlocked


class AccessTokenAuthentication(BaseAuthentication):
    """Bearer access token. request.auth holds the verified claims."""

    def authenticate(self, request):
        header = get_authorization_header(request).split()
        if not header or header[0].lower() != b"bearer":
            return None
        if len(header) != 2:
            raise AuthenticationFailed("Malformed Authorization header.")
        claims = tokens.decode_access(header[1].decode("latin-1"))
        user = User.objects.filter(pk=claims["sub"]).first()
        if user is None:
            raise AuthenticationFailed("Account not found.")
        if not user.is_active:
            raise AccountBlocked()
        return user, claims

    def authenticate_header(self, request):
        return "Bearer"


def requires(*codes: str) -> type[BasePermission]:
    """Permission class that passes when the token carries any of the codes."""

    class HasPermissionCode(BasePermission):
        def has_permission(self, request, view):
            granted = (request.auth or {}).get("perms", []) if request.auth else []
            return any(code in granted for code in codes)

    return HasPermissionCode


class IsDashboardStaff(BasePermission):
    def has_permission(self, request, view):
        return bool(request.auth and request.auth.get("perms"))
