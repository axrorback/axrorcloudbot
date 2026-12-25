"""Delivers notifications from the platform:notifications stream."""

import asyncio
import json
import logging
import time
from dataclasses import dataclass

from aiogram import Bot
from aiogram.exceptions import (
    TelegramBadRequest,
    TelegramForbiddenError,
    TelegramNotFound,
    TelegramRetryAfter,
)
from redis.asyncio import Redis
from redis.exceptions import ResponseError

from bot.identity import IdentityClient
from bot.keyboards import Keyboards
from bot.texts import DEFAULT_LANGUAGE, LANGUAGES, text

logger = logging.getLogger(__name__)

STREAM = "platform:notifications"
GROUP = "bot"
BLOCK_MS = 5000
SENT_TTL = 7 * 24 * 3600
MAX_ATTEMPTS = 20
RETRY_IDLE_MS = 30_000

# Written for staff: these link to the dashboard instead of the Mini App.
STAFF_TYPES = {"ticket.created", "ticket.user_message", "ticket.assigned"}


@dataclass(frozen=True)
class Target:
    chat_id: int
    language: str
    user_id: str | None = None


class Notifier:
    def __init__(
        self,
        bot: Bot,
        redis: Redis,
        identity: IdentityClient,
        keyboards: Keyboards,
        admin_id: int,
        consumer: str,
    ):
        self._bot = bot
        self._redis = redis
        self._identity = identity
        self._keyboards = keyboards
        self._admin_id = admin_id
        self._consumer = consumer
        self.last_loop = time.monotonic()

    async def run(self) -> None:
        delay = 1
        while True:
            try:
                await self.poll(block_ms=BLOCK_MS)
                delay = 1
            except asyncio.CancelledError:
                raise
            except Exception:
                level = logging.ERROR if delay == 1 else logging.WARNING
                logger.log(level, "notification loop failed", exc_info=True)
                await asyncio.sleep(delay)
                delay = min(delay * 2, 60)

    async def poll(self, block_ms: int | None = None) -> None:
        self.last_loop = time.monotonic()
        try:
            await self._redis.xgroup_create(STREAM, GROUP, id="0", mkstream=True)
        except ResponseError as exc:
            if "BUSYGROUP" not in str(exc):
                raise
        # First whatever failed earlier, then what is new.
        _, stale, *_ = await self._redis.xautoclaim(
            STREAM, GROUP, self._consumer, min_idle_time=RETRY_IDLE_MS, count=20
        )
        for message_id, fields in stale:
            await self._process(message_id, fields)
        streams = await self._redis.xreadgroup(
            GROUP, self._consumer, {STREAM: ">"}, count=20, block=block_ms
        )
        for message_id, fields in _messages(streams):
            await self._process(message_id, fields)

    async def _process(self, message_id: str, fields: dict[str, str]) -> None:
        """Acknowledges a message once it was sent or can never be sent."""
        try:
            data = json.loads(fields["data"])
            key, kind = f"bot:sent:{data['id']}", data["type"]
            recipient, payload = data["recipient"], data["payload"]
            if kind not in LANGUAGES[DEFAULT_LANGUAGE]:
                raise KeyError(kind)
        except (KeyError, TypeError, ValueError) as exc:
            logger.error("dropping a malformed notification: %s", type(exc).__name__)
            await self._ack(message_id)
            return
        if await self._redis.exists(key):
            await self._ack(message_id)
            return
        try:
            target = await self._target(recipient)
            if target is not None:
                await self._send(target, kind, payload)
            await self._redis.set(key, 1, ex=SENT_TTL)
        except TelegramForbiddenError:
            logger.info("the user stopped the bot", extra={"notification": kind})
            if recipient.get("user_id"):
                await self._identity.set_delivery(recipient["user_id"], False)
        except (TelegramBadRequest, TelegramNotFound) as exc:
            logger.error("Telegram refused a notification: %s", exc.message)
        except TelegramRetryAfter as exc:
            logger.warning("Telegram asked to slow down", extra={"seconds": exc.retry_after})
            await asyncio.sleep(min(exc.retry_after, 60))
            return
        except Exception as exc:  # network or identity: stays pending and is retried
            if await self._give_up(data["id"]):
                logger.error("giving up on a notification after %d attempts", MAX_ATTEMPTS)
            else:
                logger.warning("notification delayed: %s", type(exc).__name__)
                return
        await self._ack(message_id)

    async def _target(self, recipient: dict) -> Target | None:
        if recipient["kind"] == "admin":
            return Target(self._admin_id, DEFAULT_LANGUAGE)
        account = await self._identity.user(recipient["user_id"])
        if account is None or account.telegram_id is None or account.blocked:
            return None
        return Target(account.telegram_id, account.language, account.id)

    async def _send(self, target: Target, kind: str, payload: dict[str, str]) -> None:
        keyboard = None
        if ticket_id := payload.get("ticket_id"):
            build = self._keyboards.admin_ticket if kind in STAFF_TYPES else self._keyboards.ticket
            keyboard = build(target.language, ticket_id)
        body = text(target.language, kind, **payload)
        await self._bot.send_message(target.chat_id, body, reply_markup=keyboard)

    async def _give_up(self, notification_id: str) -> bool:
        key = f"bot:attempts:{notification_id}"
        attempts = await self._redis.incr(key)
        await self._redis.expire(key, SENT_TTL)
        return attempts >= MAX_ATTEMPTS

    async def _ack(self, message_id: str) -> None:
        await self._redis.xack(STREAM, GROUP, message_id)


def _messages(streams) -> list[tuple[str, dict[str, str]]]:
    """redis-py returns a list for RESP2 and a dict for RESP3."""
    if not streams:
        return []
    if isinstance(streams, dict):
        batches = streams.values()
        return [m for batch in batches for part in batch for m in _flat(part)]
    return [message for _, batch in streams for message in batch]


def _flat(part):
    return [part] if isinstance(part, tuple) else list(part)
