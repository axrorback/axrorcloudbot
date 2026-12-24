from datetime import timedelta

import jwt
import pytest
from django.conf import settings
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Role, Session
from common.redis import client as redis_client
from tests.conftest import CSRF, PASSWORD, sign_init_data

pytestmark = pytest.mark.django_db
LOGIN = "/identity/v1/auth/admin/login"
REFRESH = "/identity/v1/auth/refresh"
LOGOUT = "/identity/v1/auth/logout"


def claims(token):
    return jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=["HS256"], audience="platform")


def login(user, password=PASSWORD, client=None):
    client = client or APIClient()
    return client, client.post(LOGIN, {"username": user.username, "password": password})


def test_admin_login_issues_permissions(make_user):
    _, response = login(make_user(Role.EDITOR))
    assert response.status_code == 200
    token = claims(response.json()["access_token"])
    assert token["client"] == "admin" and "articles.write" in token["perms"]
    assert "users.block" not in token["perms"]
    cookie = response.cookies["admin_refresh"]
    assert cookie["httponly"] and cookie["samesite"] == "Strict"


def test_staff_miniapp_token_has_no_admin_permissions(api, make_user):
    admin = make_user(Role.SUPER_ADMIN)
    response = api.post(
        "/identity/v1/auth/telegram/miniapp",
        {"init_data": sign_init_data({"id": admin.telegram_id, "first_name": "A"})},
    )
    token = response.json()["access_token"]
    assert claims(token)["perms"] == [] and response.json()["user"]["permissions"] == []
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    assert api.get("/identity/v1/admin/users").status_code == 403


def test_ordinary_user_cannot_use_admin_login(make_user):
    user = make_user(username="plain")
    user.set_password(PASSWORD)
    user.save()
    _, response = login(user)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"


def test_lockout_after_repeated_failures(make_user):
    user = make_user(Role.ADMIN)
    for _ in range(5):
        assert login(user, "wrong")[1].status_code == 401
    _, response = login(user)
    assert response.status_code == 429 and int(response["Retry-After"]) > 0


def test_refresh_rotates_the_cookie(make_user):
    client, first = login(make_user(Role.ADMIN))
    old = first.cookies["admin_refresh"].value
    second = client.post(REFRESH, {"client": "admin"}, **CSRF)
    assert second.status_code == 200
    assert second.cookies["admin_refresh"].value != old


def test_refresh_needs_the_csrf_header_and_a_known_origin(make_user):
    client, _ = login(make_user(Role.ADMIN))
    assert client.post(REFRESH, {"client": "admin"}).status_code == 403
    evil = client.post(REFRESH, {"client": "admin"}, HTTP_ORIGIN="https://evil.example", **CSRF)
    assert evil.status_code == 403
    good = client.post(REFRESH, {"client": "admin"}, HTTP_ORIGIN="http://localhost:8080", **CSRF)
    assert good.status_code == 200


def test_cookie_of_one_client_does_not_refresh_the_other(make_user):
    client, first = login(make_user(Role.ADMIN))
    client.cookies["miniapp_refresh"] = first.cookies["admin_refresh"].value
    assert client.post(REFRESH, {"client": "miniapp"}, **CSRF).status_code == 401


def test_parallel_refresh_within_grace_keeps_the_session(make_user):
    client, first = login(make_user(Role.ADMIN))
    old = first.cookies["admin_refresh"].value
    client.post(REFRESH, {"client": "admin"}, **CSRF)
    client.cookies["admin_refresh"] = old
    again = client.post(REFRESH, {"client": "admin"}, **CSRF)
    assert again.status_code == 200 and "admin_refresh" not in again.cookies


def test_replayed_refresh_token_closes_the_session(make_user):
    client, first = login(make_user(Role.ADMIN))
    old = first.cookies["admin_refresh"].value
    second = client.post(REFRESH, {"client": "admin"}, **CSRF)
    current, access = second.cookies["admin_refresh"].value, second.json()["access_token"]
    Session.objects.update(rotated_at=timezone.now() - timedelta(minutes=5))

    client.cookies["admin_refresh"] = old
    assert client.post(REFRESH, {"client": "admin"}, **CSRF).status_code == 401
    client.cookies["admin_refresh"] = current
    assert client.post(REFRESH, {"client": "admin"}, **CSRF).status_code == 401
    me = APIClient().get("/identity/v1/me", HTTP_AUTHORIZATION=f"Bearer {access}")
    assert me.json()["error"]["code"] == "token_revoked"


def test_expired_session_cannot_refresh(make_user):
    client, _ = login(make_user(Role.ADMIN))
    Session.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    assert client.post(REFRESH, {"client": "admin"}, **CSRF).status_code == 401


def test_logout_revokes_access_and_refresh(make_user):
    client, first = login(make_user(Role.ADMIN))
    assert client.post(LOGOUT, {"client": "admin"}, **CSRF).status_code == 204
    header = {"HTTP_AUTHORIZATION": f"Bearer {first.json()['access_token']}"}
    assert APIClient().get("/identity/v1/me", **header).status_code == 401
    client.cookies["admin_refresh"] = first.cookies["admin_refresh"].value
    assert client.post(REFRESH, {"client": "admin"}, **CSRF).status_code == 401


@pytest.mark.parametrize(
    "change",
    [{"aud": "other"}, {"iss": "other"}, {"exp": 1}],
)
def test_foreign_or_expired_tokens_are_rejected(make_user, change):
    _, response = login(make_user(Role.ADMIN))
    forged = {**claims(response.json()["access_token"]), **change}
    token = jwt.encode(forged, settings.JWT_SECRET_KEY, algorithm="HS256")
    header = {"HTTP_AUTHORIZATION": f"Bearer {token}"}
    assert APIClient().get("/identity/v1/me", **header).status_code == 401


def test_unsigned_token_is_rejected(make_user):
    _, response = login(make_user(Role.ADMIN))
    token = jwt.encode(claims(response.json()["access_token"]), None, algorithm="none")
    header = {"HTTP_AUTHORIZATION": f"Bearer {token}"}
    assert APIClient().get("/identity/v1/me", **header).status_code == 401


def test_password_change_closes_other_sessions(make_user):
    user = make_user(Role.EDITOR)
    other, _ = login(user)
    client, response = login(user)
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.json()['access_token']}")
    url = "/identity/v1/me/password"
    wrong = {"current_password": "nope", "new_password": "another-Long-secret-1"}
    assert client.post(url, wrong).status_code == 422
    weak = {"current_password": PASSWORD, "new_password": "123"}
    assert client.post(url, weak).status_code == 422
    good = {"current_password": PASSWORD, "new_password": "another-Long-secret-1"}
    assert client.post(url, good).status_code == 204
    assert other.post(REFRESH, {"client": "admin"}, **CSRF).status_code == 401
    assert client.post(REFRESH, {"client": "admin"}, **CSRF).status_code == 200


def test_one_user_cannot_close_anothers_session(make_user, admin_client):
    victim = make_user(Role.EDITOR)
    login(victim)
    session = Session.objects.get(user=victim)
    client = admin_client(make_user(Role.SUPER_ADMIN))
    assert client.delete(f"/identity/v1/me/sessions/{session.pk}").status_code == 404


def test_revocation_markers_follow_the_contract(make_user):
    user = make_user(Role.ADMIN)
    client, response = login(user)
    sid = claims(response.json()["access_token"])["sid"]
    client.post(LOGOUT, {"client": "admin"}, **CSRF)
    assert redis_client().get(f"auth:revoked:sid:{sid}") == "1"
