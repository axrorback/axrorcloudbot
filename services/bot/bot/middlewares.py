import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

from aiogram import BaseMiddleware
from aiogram.types import Message, TelegramObject
from redis.asyncio import Redis
from redis.exceptions import RedisError

from bot.identity import IdentityClient, IdentityError
from bot.texts import language_of, text

logger = logging.getLogger(__name__)
Handler = Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]]


class FloodMiddleware(BaseMiddleware):
    """Silently drops messages above the limit, so floods cost no API calls."""

    LIMIT = 20
    WINDOW = 60

    def __init__(self, redis: Redis):
        self._redis = redis

    async def __call__(self, handler: Handler, event: TelegramObject, data: dict[str, Any]) -> Any:
        user = data.get("event_from_user")
        if user is not None and await self._exceeded(user.id):
            return None
        return await handler(event, data)

    async def _exceeded(self, user_id: int) -> bool:
        key = f"bot:flood:{user_id}:{int(time.time()) // self.WINDOW}"
        try:
            async with self._redis.pipeline() as pipe:
                count, _ = await pipe.incr(key).expire(key, self.WINDOW * 2).execute()
            return count > self.LIMIT
        except RedisError:
            return False


class AccountMiddleware(BaseMiddleware):
    """Registers or updates the sender in Django and stops blocked accounts.

    When Django is down the menu still works: the Mini App checks the account
    again on its own, so nothing protected depends on this step.
    """

    def __init__(self, identity: IdentityClient):
        self._identity = identity

    async def __call__(self, handler: Handler, event: TelegramObject, data: dict[str, Any]) -> Any:
        user = data.get("event_from_user")
        if user is None or user.is_bot:
            return None
        data["account"], data["language"] = None, language_of(user.language_code)
        try:
            account = await self._identity.sync(user)
        except IdentityError:
            logger.exception("could not synchronize a user")
            return await handler(event, data)
        data["account"], data["language"] = account, account.language
        if account.blocked:
            if isinstance(event, Message):
                await event.answer(text(account.language, "blocked"))
            return None
        return await handler(event, data)
