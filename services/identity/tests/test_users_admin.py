import json

import pytest

from accounts.models import Role, Status, User
from accounts.roles import ROLE_PERMISSIONS
from common.redis import client as redis_client
from events import outbox
from events.models import OutboxEvent
from tests.conftest import PASSWORD

pytestmark = pytest.mark.django_db
USERS = "/identity/v1/admin/users"


@pytest.mark.parametrize(
    ("method", "path", "needed"),
    [
        ("get", USERS, "users.view"),
        ("post", USERS + "/{id}/block", "users.block"),
        ("post", USERS + "/{id}/unblock", "users.block"),
        ("patch", USERS + "/{id}/role", "users.role"),
        ("post", USERS + "/{id}/credentials", "users.role"),
        ("post", "/identity/v1/admin/staff", "users.role"),
    ],
)
@pytest.mark.parametrize("role", [r for r in Role if r != Role.USER])
def test_permission_matrix(make_user, admin_client, method, path, needed, role):
    client = admin_client(make_user(role))
    url = path.format(id=make_user().pk)
    response = getattr(client, method)(url, {})
    allowed = needed in ROLE_PERMISSIONS[role]
    assert (response.status_code != 403) == allowed
    assert getattr(client.__class__(), method)(url, {}).status_code == 401


def test_search_and_filters(make_user, admin_client):
    ali = make_user(first_name="Ali", last_name="Karimov", telegram_username="alik")
    make_user(first_name="Vali", status=Status.BLOCKED)
    client = admin_client(make_user(Role.ADMIN))

    def ids(**params):
        return [item["id"] for item in client.get(USERS, params).json()["items"]]

    assert ids(q="ali karimov") == [str(ali.pk)]
    assert ids(q="@alik") == [str(ali.pk)]
    assert ids(q=str(ali.telegram_id)) == [str(ali.pk)]
    assert len(ids(status="blocked")) == 1
    assert client.get(USERS, {"role": "king"}).status_code == 422
    page = client.get(USERS, {"page_size": 1}).json()
    assert page["total"] == 3 and len(page["items"]) == 1


def test_block_ends_access_immediately(make_user, admin_client):
    editor = make_user(Role.EDITOR)
    victim = admin_client(editor)
    boss = admin_client(make_user(Role.ADMIN))
    assert victim.get("/identity/v1/me").status_code == 200
    response = boss.post(f"{USERS}/{editor.pk}/block", {"reason": "spam"})
    assert response.json()["status"] == "blocked"
    assert victim.get("/identity/v1/me").status_code in (401, 403)
    assert redis_client().exists(f"auth:revoked:user:{editor.pk}")
    boss.post(f"{USERS}/{editor.pk}/unblock")
    assert admin_client(editor).get("/identity/v1/me").status_code == 200


def test_nobody_manages_equals_or_themselves(make_user, admin_client):
    admin, peer, owner = make_user(Role.ADMIN), make_user(Role.ADMIN), make_user(Role.SUPER_ADMIN)
    client = admin_client(admin)
    for target in (admin, peer, owner):
        assert client.post(f"{USERS}/{target.pk}/block", {}).status_code == 403


def test_only_super_admin_grants_admin(make_user, admin_client):
    user = make_user()
    url = f"{USERS}/{user.pk}/role"
    admin, owner = admin_client(make_user(Role.ADMIN)), admin_client(make_user(Role.SUPER_ADMIN))
    assert admin.patch(url, {"role": "admin"}).status_code == 403
    assert admin.patch(url, {"role": "editor"}).status_code == 200
    assert owner.patch(url, {"role": "admin"}).status_code == 200
    user.refresh_from_db()
    assert user.role == Role.ADMIN


def test_create_staff_and_credentials(make_user, admin_client):
    owner = admin_client(make_user(Role.SUPER_ADMIN))
    data = {"username": "Helper", "password": PASSWORD, "first_name": "H", "role": "editor"}
    assert owner.post("/identity/v1/admin/staff", data).status_code == 201
    assert owner.post("/identity/v1/admin/staff", {**data, "username": "helper"}).status_code == 409
    weak = {**data, "username": "other", "password": "short"}
    assert owner.post("/identity/v1/admin/staff", weak).status_code == 422
    assert User.objects.get(username="Helper").password.startswith("argon2")

    promoted = make_user()
    url = f"{USERS}/{promoted.pk}/credentials"
    assert owner.post(url, {"username": "prom", "password": PASSWORD}).status_code == 422
    owner.patch(f"{USERS}/{promoted.pk}/role", {"role": "editor"})
    assert owner.post(url, {"username": "prom", "password": PASSWORD}).status_code == 200


def test_audit_reaches_the_stream_exactly_once(make_user, admin_client):
    boss = make_user(Role.ADMIN)
    target = make_user()
    admin_client(boss).post(f"{USERS}/{target.pk}/block", {"reason": "spam"})
    assert outbox.relay() == 2  # login + block
    assert outbox.relay() == 0 and not OutboxEvent.objects.exists()
    events = [json.loads(f["data"]) for _, f in redis_client().xrange("platform:events")]
    blocked = next(e for e in events if e["action"] == "user.blocked")
    assert blocked["actor_id"] == str(boss.pk)
    assert blocked["resource_id"] == str(target.pk)
    assert blocked["metadata"] == {"reason": "spam"}
