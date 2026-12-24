"""Verification of data signed by Telegram.

https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
https://core.telegram.org/widgets/login#checking-authorization
"""

import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from urllib.parse import parse_qsl

from django.conf import settings
from rest_framework.exceptions import AuthenticationFailed

_CLOCK_SKEW = 60


@dataclass(frozen=True)
class TelegramUser:
    id: int
    first_name: str = ""
    last_name: str = ""
    username: str = ""
    photo_url: str = ""
    language_code: str = ""
    is_premium: bool = False


def verify_init_data(init_data: str) -> TelegramUser:
    try:
        pairs = parse_qsl(init_data, strict_parsing=True, keep_blank_values=True)
    except ValueError:
        raise _invalid() from None
    fields = dict(pairs)
    if len(fields) != len(pairs):  # duplicate keys would make the signed text ambiguous
        raise _invalid()
    secret = hmac.new(b"WebAppData", settings.TELEGRAM_BOT_TOKEN.encode(), hashlib.sha256).digest()
    _check(fields, secret, settings.TELEGRAM_INIT_DATA_MAX_AGE)
    try:
        user = json.loads(fields["user"])
        return _user(user)
    except KeyError, TypeError, ValueError:
        raise _invalid() from None


def verify_widget(data: dict) -> TelegramUser:
    fields = {key: str(value) for key, value in data.items() if value is not None}
    secret = hashlib.sha256(settings.TELEGRAM_BOT_TOKEN.encode()).digest()
    _check(fields, secret, settings.TELEGRAM_WIDGET_MAX_AGE)
    try:
        return _user({**fields, "id": int(fields["id"])})
    except KeyError, ValueError:
        raise _invalid() from None


def _check(fields: dict[str, str], secret: bytes, max_age: int) -> None:
    received = fields.pop("hash", "")
    text = "\n".join(f"{key}={fields[key]}" for key in sorted(fields))
    expected = hmac.new(secret, text.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected.encode(), received.encode()):
        raise _invalid()
    try:
        age = time.time() - int(fields["auth_date"])
    except KeyError, ValueError:
        raise _invalid() from None
    if age > max_age or age < -_CLOCK_SKEW:
        raise AuthenticationFailed("Telegram sign-in data has expired.", code="token_expired")


def _user(data: dict) -> TelegramUser:
    if not isinstance(data["id"], int) or data["id"] <= 0:
        raise ValueError("invalid id")
    photo = str(data.get("photo_url") or "")
    return TelegramUser(
        id=data["id"],
        first_name=str(data.get("first_name") or "")[:128],
        last_name=str(data.get("last_name") or "")[:128],
        username=str(data.get("username") or "")[:64],
        photo_url=photo if photo.startswith("https://") and len(photo) <= 512 else "",
        language_code=str(data.get("language_code") or "")[:16],
        is_premium=data.get("is_premium") is True,
    )


def _invalid() -> AuthenticationFailed:
    return AuthenticationFailed("Telegram signature is not valid.", code="invalid_signature")
