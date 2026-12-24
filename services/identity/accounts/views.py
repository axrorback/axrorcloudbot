from urllib.parse import urlsplit

from django.conf import settings
from django.db.models import Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts import serializers as s
from accounts import services, tokens
from accounts.authentication import IsDashboardStaff, requires
from accounts.models import Client, Role, Session, User
from accounts.roles import TICKETS_ASSIGN, USERS_BLOCK, USERS_ROLE, USERS_VIEW, permissions_of
from accounts.telegram import verify_init_data, verify_widget
from common.throttling import AuthThrottle

_COOKIES = {Client.MINIAPP: "miniapp_refresh", Client.ADMIN: "admin_refresh"}


def _validated(serializer_class, data):
    serializer = serializer_class(data=data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def _token_response(user: User, issued: tokens.IssuedTokens) -> Response:
    client = issued.session.client
    response = Response(
        {
            "access_token": issued.access,
            "expires_in": int(settings.JWT_ACCESS_TTL.total_seconds()),
            "user": s.MeSerializer(user, context={"client": client}).data,
        }
    )
    if issued.refresh:
        response.set_cookie(
            _COOKIES[client],
            issued.refresh,
            expires=issued.session.expires_at,
            path=settings.REFRESH_COOKIE_PATH,
            secure=settings.REFRESH_COOKIE_SECURE,
            httponly=True,
            samesite="Strict" if client == Client.ADMIN else "Lax",
        )
    return response


def _assert_same_site(request) -> None:
    """CSRF protection for the cookie-authenticated endpoints.

    A cross-site page cannot send the custom header without a CORS preflight, and
    the Origin check covers misconfigured proxies.
    """
    if request.headers.get("X-Requested-With") != "platform":
        raise PermissionDenied("Missing X-Requested-With header.")
    origin = request.headers.get("Origin")
    if origin:
        allowed = {_origin(o) for o in settings.CSRF_TRUSTED_ORIGINS}
        if _origin(origin) not in allowed:
            raise PermissionDenied("Origin is not allowed.")


def _origin(url: str) -> str:
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}".lower()


class AuthView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthThrottle]


class MiniAppLoginView(AuthView):
    @extend_schema(request=s.MiniAppLoginSerializer, responses=s.TokenResponseSerializer)
    def post(self, request):
        """Sign in with raw Telegram Mini App initData."""
        data = _validated(s.MiniAppLoginSerializer, request.data)
        return _token_response(
            *services.sign_in_telegram(verify_init_data(data["init_data"]), request)
        )


class WidgetLoginView(AuthView):
    @extend_schema(request=s.WidgetLoginSerializer, responses=s.TokenResponseSerializer)
    def post(self, request):
        """Sign in from a normal browser with the Telegram Login Widget."""
        data = _validated(s.WidgetLoginSerializer, request.data)
        return _token_response(*services.sign_in_telegram(verify_widget(dict(data)), request))


class AdminLoginView(AuthView):
    @extend_schema(request=s.AdminLoginSerializer, responses=s.TokenResponseSerializer)
    def post(self, request):
        """Sign in to the admin dashboard."""
        data = _validated(s.AdminLoginSerializer, request.data)
        return _token_response(*services.sign_in_admin(data["username"], data["password"], request))


class RefreshView(AuthView):
    @extend_schema(request=s.ClientSerializer, responses=s.TokenResponseSerializer)
    def post(self, request):
        """Exchange the refresh cookie for a new access token."""
        _assert_same_site(request)
        client = _validated(s.ClientSerializer, request.data)["client"]
        cookie = request.COOKIES.get(_COOKIES[client])
        if not cookie:
            raise AuthenticationFailed("Not signed in.")
        issued = tokens.rotate(cookie, client)
        return _token_response(issued.session.user, issued)


class LogoutView(AuthView):
    @extend_schema(request=s.ClientSerializer, responses={204: None})
    def post(self, request):
        """Close the session behind the refresh cookie."""
        _assert_same_site(request)
        client = _validated(s.ClientSerializer, request.data)["client"]
        if cookie := request.COOKIES.get(_COOKIES[client]):
            services.sign_out(cookie, client, request)
        response = Response(status=204)
        response.delete_cookie(_COOKIES[client], path=settings.REFRESH_COOKIE_PATH)
        return response


class MyPasswordView(APIView):
    permission_classes = [IsDashboardStaff]
    throttle_classes = [AuthThrottle]

    @extend_schema(request=s.PasswordChangeSerializer, responses={204: None})
    def post(self, request):
        """Change the own dashboard password and close all other sessions."""
        data = _validated(s.PasswordChangeSerializer, request.data)
        services.change_own_password(
            request.user,
            data["current_password"],
            data["new_password"],
            request.auth["sid"],
            request,
        )
        return Response(status=204)


class MySessionsView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = s.SessionSerializer
    queryset = Session.objects.none()

    def get_queryset(self):
        return Session.objects.filter(user=self.request.user, revoked_at=None).order_by(
            "-created_at"
        )

    def get_serializer_context(self):
        auth = self.request.auth if self.request else None
        return {**super().get_serializer_context(), "session_id": (auth or {}).get("sid", "")}


class MySessionView(APIView):
    @extend_schema(request=None, responses={204: None})
    def delete(self, request, session_id):
        """Close one of the own sessions."""
        tokens.revoke_session(get_object_or_404(Session, pk=session_id, user=request.user))
        return Response(status=204)


class AdminUserListView(generics.ListAPIView):
    permission_classes = [requires(USERS_VIEW)]
    serializer_class = s.AdminUserSerializer
    queryset = User.objects.none()

    @extend_schema(parameters=[s.UserFilterSerializer])
    def get(self, request, *args, **kwargs):
        """Search and filter users."""
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        filters = _validated(s.UserFilterSerializer, self.request.query_params)
        users = User.objects.order_by(filters["ordering"], "id")
        for field in ("role", "status"):
            if value := filters.get(field):
                users = users.filter(**{field: value})
        return search_users(users, filters.get("q", ""))


def search_users(users, query: str):
    query = query.strip().lstrip("@")
    if not query:
        return users
    match = Q()
    for word in query.split()[:5]:
        match &= (
            Q(first_name__icontains=word)
            | Q(last_name__icontains=word)
            | Q(username__icontains=word)
            | Q(telegram_username__icontains=word)
        )
    if query.isdecimal() and len(query) <= 18:
        match |= Q(telegram_id=int(query))
    return users.filter(match)


class AdminUserView(generics.RetrieveAPIView):
    """One user with Telegram profile information."""

    permission_classes = [requires(USERS_VIEW)]
    serializer_class = s.AdminUserSerializer
    queryset = User.objects.all()


class _UserActionView(APIView):
    def target(self, pk) -> User:
        return get_object_or_404(User, pk=pk)

    def reply(self, user: User, status: int = 200) -> Response:
        return Response(s.AdminUserSerializer(user).data, status=status)


class BlockView(_UserActionView):
    permission_classes = [requires(USERS_BLOCK)]

    @extend_schema(request=s.BlockSerializer, responses=s.AdminUserSerializer)
    def post(self, request, pk):
        """Block a user and end all their sessions immediately."""
        reason = _validated(s.BlockSerializer, request.data)["reason"]
        return self.reply(services.block(request.user, self.target(pk), reason, request))


class UnblockView(_UserActionView):
    permission_classes = [requires(USERS_BLOCK)]

    @extend_schema(request=None, responses=s.AdminUserSerializer)
    def post(self, request, pk):
        """Unblock a user."""
        return self.reply(services.unblock(request.user, self.target(pk), request))


class RoleView(_UserActionView):
    permission_classes = [requires(USERS_ROLE)]

    @extend_schema(request=s.RoleSerializer, responses=s.AdminUserSerializer)
    def patch(self, request, pk):
        """Change a user's role."""
        role = _validated(s.RoleSerializer, request.data)["role"]
        return self.reply(services.change_role(request.user, self.target(pk), role, request))


class CredentialsView(_UserActionView):
    permission_classes = [requires(USERS_ROLE)]

    @extend_schema(request=s.CredentialsSerializer, responses=s.AdminUserSerializer)
    def post(self, request, pk):
        """Set the dashboard login of a staff member."""
        data = _validated(s.CredentialsSerializer, request.data)
        user = services.set_credentials(
            request.user, self.target(pk), data["username"], data["password"], request
        )
        return self.reply(user)


class StaffView(_UserActionView):
    def get_permissions(self):
        if self.request.method == "POST":
            return [requires(USERS_ROLE)()]
        return [requires(TICKETS_ASSIGN, USERS_VIEW)()]

    @extend_schema(responses=s.StaffSerializer(many=True))
    def get(self, request):
        """Active staff members, for assignment lists."""
        staff = User.objects.exclude(role=Role.USER).filter(status="active").order_by("first_name")
        return Response(s.StaffSerializer(staff[:200], many=True).data)

    @extend_schema(request=s.CreateStaffSerializer, responses={201: s.AdminUserSerializer})
    def post(self, request):
        """Create a dashboard account."""
        data = _validated(s.CreateStaffSerializer, request.data)
        return self.reply(services.create_staff(request.user, data, request), status=201)


class RolesView(APIView):
    permission_classes = [IsDashboardStaff]

    @extend_schema(responses=s.RoleInfoSerializer(many=True))
    def get(self, request):
        """Roles and the permissions they carry."""
        return Response(
            [{"role": r.value, "label": r.label, "permissions": permissions_of(r)} for r in Role]
        )
