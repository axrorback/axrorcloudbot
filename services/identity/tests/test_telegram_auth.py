import time

import pytest

from accounts.models import Status, User
from tests.conftest import sign_init_data, sign_widget

pytestmark = pytest.mark.django_db
URL = "/identity/v1/auth/telegram/miniapp"
TG_USER = {"id": 777, "first_name": "Ali", "username": "ali", "language_code": "uz"}


def error(response):
    return response.json()["error"]["code"]


def test_valid_init_data_registers_and_signs_in(api):
    response = api.post(URL, {"init_data": sign_init_data(TG_USER)})
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["display_name"] == "Ali"
    assert body["user"]["language"] == "uz"
    assert User.objects.get(telegram_id=777).telegram_username == "ali"
    cookie = response.cookies["miniapp_refresh"]
    assert cookie["httponly"] and cookie["samesite"] == "Lax"
    assert cookie["path"] == "/identity/v1/auth/"


def test_second_sign_in_updates_instead_of_duplicating(api):
    api.post(URL, {"init_data": sign_init_data(TG_USER)})
    api.post(URL, {"init_data": sign_init_data({**TG_USER, "first_name": "Vali"})})
    assert User.objects.get(telegram_id=777).first_name == "Vali"


def test_signature_field_is_part_of_the_signed_text(api):
    assert api.post(URL, {"init_data": sign_init_data(TG_USER, signature="x")}).status_code == 200


@pytest.mark.parametrize(
    "init_data",
    [
        "",
        "garbage",
        "user=%7B%22id%22%3A777%7D&auth_date=1&hash=00",
        sign_init_data(TG_USER, token="another:token").replace("another", ""),
    ],
)
def test_bad_signature_is_rejected(api, init_data):
    assert api.post(URL, {"init_data": init_data}).status_code in (401, 422)
    assert not User.objects.exists()


def test_tampered_user_is_rejected(api):
    init_data = sign_init_data(TG_USER).replace("777", "778")
    response = api.post(URL, {"init_data": init_data})
    assert (response.status_code, error(response)) == (401, "invalid_signature")


def test_duplicate_fields_are_rejected(api):
    init_data = "user=%7B%22id%22%3A1%7D&" + sign_init_data(TG_USER)
    assert api.post(URL, {"init_data": init_data}).status_code == 401


def test_expired_init_data_is_rejected(api):
    response = api.post(URL, {"init_data": sign_init_data(TG_USER, auth_date=time.time() - 90000)})
    assert (response.status_code, error(response)) == (401, "token_expired")


def test_client_supplied_id_is_ignored(api):
    api.post(URL, {"init_data": sign_init_data(TG_USER), "id": 1, "telegram_id": 1})
    assert list(User.objects.values_list("telegram_id", flat=True)) == [777]


def test_blocked_user_cannot_sign_in(api, make_user):
    user = make_user(status=Status.BLOCKED)
    response = api.post(URL, {"init_data": sign_init_data({"id": user.telegram_id})})
    assert (response.status_code, error(response)) == (403, "account_blocked")


def test_widget_sign_in(api):
    data = sign_widget(id=55, first_name="Olim", username="olim")
    url = "/identity/v1/auth/telegram/widget"
    assert api.post(url, data).status_code == 200
    assert api.post(url, {**data, "id": 56}).status_code == 401
    old = sign_widget(id=55, first_name="Olim", auth_date=int(time.time()) - 3600)
    assert api.post(url, old).status_code == 401
