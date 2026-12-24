"""Client for Django's internal API. The bot has no database of its own."""

from dataclasses import dataclass

import aiohttp
from aiogram.types import User as TelegramUser


class IdentityError(Exception):
    """The identity service did not answer as expected."""


@dataclass(frozen=True)
class Account:
    id: str
    telegram_id: int | None
    display_name: str
    language: str
    status: str
    can_receive_messages: bool

    @property
    def blocked(self) -> bool:
        return self.status != "active"

    @classmethod
    def parse(cls, data: dict) -> Account:
        return cls(**{field: data[field] for field in cls.__dataclass_fields__})


class IdentityClient:
    def __init__(self, session: aiohttp.ClientSession, base_url: str, token: str):
        self._session = session
        self._base = f"{base_url}/internal/v1"
        self._headers = {"Authorization": f"Bearer {token}", "X-Service-Name": "bot"}
        self._timeout = aiohttp.ClientTimeout(total=5)

    async def sync(self, user: TelegramUser) -> Account:
        """Registers the user, or updates what Telegram knows about them."""
        data = await self._call(
            "POST",
            "/users/sync",
            {
                "telegram_id": user.id,
                "first_name": user.first_name or "",
                "last_name": user.last_name or "",
                "username": user.username or "",
                "language_code": user.language_code or "",
                "is_premium": bool(user.is_premium),
            },
        )
        return Account.parse(data["user"])

    async def user(self, user_id: str) -> Account | None:
        data = await self._call("GET", f"/users/{user_id}", missing_ok=True)
        return Account.parse(data) if data else None

    async def set_delivery(self, user_id: str, possible: bool) -> None:
        await self._call("POST", f"/users/{user_id}/delivery", {"can_receive_messages": possible})

    async def _call(
        self, method: str, path: str, body: dict | None = None, *, missing_ok: bool = False
    ) -> dict | None:
        try:
            async with self._session.request(
                method, self._base + path, json=body, headers=self._headers, timeout=self._timeout
            ) as response:
                if response.status == 404 and missing_ok:
                    return None
                if response.status == 204:
                    return None
                if response.status != 200:
                    raise IdentityError(f"identity answered {response.status}")
                return await response.json()
        except (aiohttp.ClientError, TimeoutError) as exc:
            raise IdentityError(f"identity is not reachable: {type(exc).__name__}") from exc
