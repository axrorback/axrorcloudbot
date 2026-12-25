import pytest
from django.conf import settings
from django.core.management import CommandError, call_command
from rest_framework.test import APIClient

from accounts.models import Role, User
from tests.conftest import sign_init_data

pytestmark = pytest.mark.django_db
PREFS = {
    "theme": "dark",
    "font_family": "serif",
    "font_size": 18,
    "line_height": 1.7,
    "paragraph_spacing": 1.2,
    "content_width": 68,
    "text_align": "left",
    "background_color": "#ffffff",
    "text_color": "#222222",
    "accent_color": None,
}


@pytest.fixture
def member(api):
    response = api.post(
        "/identity/v1/auth/telegram/miniapp",
        {"init_data": sign_init_data({"id": 9, "first_name": "Bek", "language_code": "en"})},
    )
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {response.json()['access_token']}")
    return api


def service(name):
    client = APIClient()
    client.credentials(
        HTTP_AUTHORIZATION=f"Bearer {settings.INTERNAL_TOKENS[name]}", HTTP_X_SERVICE_NAME=name
    )
    return client


def test_language_and_preferences(member):
    assert member.get("/identity/v1/me").json()["language"] == "en"
    assert member.patch("/identity/v1/me", {"language": "uz"}).json()["language"] == "uz"
    assert member.patch("/identity/v1/me", {"language": "xx"}).status_code == 422
    url = "/identity/v1/me/preferences"
    assert member.get(url).json() == {"preferences": None, "updated_at": None}
    assert member.put(url, PREFS).status_code == 200
    assert member.get(url).json()["preferences"] == PREFS


@pytest.mark.parametrize(
    "change",
    [
        {"font_size": 99},
        {"theme": "neon"},
        {"text_color": "#eeeeee"},
        {"text_color": None},
        {"accent_color": "red;background:url(x)"},
    ],
)
def test_invalid_preferences(member, change):
    assert member.put("/identity/v1/me/preferences", {**PREFS, **change}).status_code == 422


def test_anonymous_has_no_profile(api):
    assert api.get("/identity/v1/me").status_code == 401


def test_bot_sync_creates_then_updates():
    bot = service("bot")
    url = "/internal/v1/users/sync"
    first = bot.post(url, {"telegram_id": 5, "first_name": "Ali", "language_code": "uz"}).json()
    second = bot.post(url, {"telegram_id": 5, "first_name": "Vali"}).json()
    assert first["created"] and not second["created"]
    assert first["user"]["id"] == second["user"]["id"]
    user = User.objects.get(telegram_id=5)
    assert user.first_name == "Vali" and user.can_receive_messages
    bot.post(f"/internal/v1/users/{user.pk}/delivery", {"can_receive_messages": False})
    user.refresh_from_db()
    assert not user.can_receive_messages


def test_internal_api_checks_the_caller(make_user, admin_client):
    batch = "/internal/v1/users/batch"
    user = make_user()
    assert APIClient().post(batch, {"ids": []}).status_code == 401
    wrong = APIClient()
    wrong.credentials(HTTP_AUTHORIZATION="Bearer nope", HTTP_X_SERVICE_NAME="platform")
    assert wrong.post(batch, {"ids": []}).status_code == 401
    assert admin_client(make_user(Role.SUPER_ADMIN)).post(batch, {"ids": []}).status_code == 401
    assert service("bot").post(batch, {"ids": []}).status_code == 403
    assert service("platform").post("/internal/v1/users/sync", {}).status_code == 403
    found = service("platform").post(batch, {"ids": [str(user.pk)]}).json()
    assert [u["id"] for u in found] == [str(user.pk)]


def test_batch_does_not_query_per_user(make_user, django_assert_max_num_queries):
    ids = [str(make_user().pk) for _ in range(10)]
    with django_assert_max_num_queries(2):
        service("platform").post("/internal/v1/users/batch", {"ids": ids})


def test_search_and_stats(make_user):
    user = make_user(first_name="Nodira")
    make_user(status="blocked")
    platform = service("platform")
    found = platform.get("/internal/v1/users/search", {"q": "nodi"}).json()
    assert found == {"ids": [str(user.pk)]}
    stats = platform.get("/internal/v1/users/stats", {"days": 7}).json()
    assert (stats["total"], stats["new"], stats["blocked"]) == (2, 2, 1)
    assert stats["registrations"][0]["count"] == 2


def test_health(api):
    assert api.get("/healthz").json() == {"status": "ok"}
    assert api.get("/readyz").json()["checks"] == {"database": "ok", "redis": "ok"}


def test_unknown_path_uses_the_error_envelope(api):
    assert api.get("/identity/v1/nope").json()["error"]["code"] == "not_found"


def test_create_superadmin(monkeypatch):
    monkeypatch.setenv("SUPERADMIN_PASSWORD", "a-Very-long-pass-77")
    call_command("create_superadmin", "owner", "--telegram-id", "42")
    assert User.objects.get(username="owner").role == Role.SUPER_ADMIN
    with pytest.raises(CommandError):
        call_command("create_superadmin", "owner")
