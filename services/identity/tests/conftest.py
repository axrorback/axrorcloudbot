import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

import pytest
from django.conf import settings
from django.core.cache import cache
from rest_framework.test import APIClient

from accounts.models import Role, User
from common.redis import client as redis_client
from profiles.models import Profile

PASSWORD = "correct-Horse-battery-9"
CSRF = {"HTTP_X_REQUESTED_WITH": "platform"}


@pytest.fixture(autouse=True)
def clean_redis():
    cache.clear()
    redis_client().delete("platform:events")
    yield


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture
def make_user(db):
    counter = iter(range(1000, 100000))

    def make(role=Role.USER, **extra):
        number = next(counter)
        values = {"telegram_id": number, "first_name": f"User{number}", "role": role, **extra}
        if role != Role.USER:
            values.setdefault("username", f"staff{number}")
        user = User(**values)
        if role != Role.USER:
            user.set_password(PASSWORD)
        user.save()
        Profile.objects.create(user=user)
        return user

    return make


@pytest.fixture
def admin_client():
    def login(user) -> APIClient:
        client = APIClient()
        response = client.post(
            "/identity/v1/auth/admin/login", {"username": user.username, "password": PASSWORD}
        )
        assert response.status_code == 200, response.content
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.json()['access_token']}")
        return client

    return login


def sign_init_data(user: dict, *, auth_date=None, token=None, **extra) -> str:
    fields = {
        "auth_date": str(int(auth_date or time.time())),
        "query_id": "AAE1",
        "user": json.dumps(user, separators=(",", ":")),
        **extra,
    }
    text = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    key = hmac.new(
        b"WebAppData", (token or settings.TELEGRAM_BOT_TOKEN).encode(), hashlib.sha256
    ).digest()
    fields["hash"] = hmac.new(key, text.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


def sign_widget(**fields) -> dict:
    fields.setdefault("auth_date", int(time.time()))
    text = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    key = hashlib.sha256(settings.TELEGRAM_BOT_TOKEN.encode()).digest()
    return {**fields, "hash": hmac.new(key, text.encode(), hashlib.sha256).hexdigest()}
