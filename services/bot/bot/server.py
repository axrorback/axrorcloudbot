"""HTTP side of the bot: the webhook and health endpoints."""

import asyncio
import logging
import time

from aiogram import Bot, Dispatcher
from aiogram.webhook.aiohttp_server import SimpleRequestHandler
from aiohttp import web
from redis.asyncio import Redis

from bot.notifications import Notifier

logger = logging.getLogger(__name__)
WEBHOOK_PATH = "/telegram/webhook"
MAX_UPDATE_BYTES = 1024 * 1024
LOOP_MAX_AGE = 120


class TelegramStatus:
    """Remembers whether Telegram answered recently, so that health checks do not
    cause one API call each."""

    CHECK_SECONDS = 60

    def __init__(self, bot: Bot):
        self._bot = bot
        self.ok = False

    async def run(self) -> None:
        while True:
            try:
                await self._bot.get_me()
                self.ok = True
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.ok = False
                logger.warning("Telegram is not reachable: %s", type(exc).__name__)
            await asyncio.sleep(self.CHECK_SECONDS)


def build_app(
    bot: Bot,
    dispatcher: Dispatcher,
    redis: Redis,
    notifier: Notifier,
    telegram: TelegramStatus,
    secret: str | None,
) -> web.Application:
    async def live(_: web.Request) -> web.Response:
        alive = time.monotonic() - notifier.last_loop < LOOP_MAX_AGE
        status = 200 if alive else 503
        return web.json_response({"status": "ok" if alive else "error"}, status=status)

    async def ready(_: web.Request) -> web.Response:
        try:
            await redis.ping()
            redis_ok = True
        except Exception:
            redis_ok = False
        checks = {"redis": redis_ok, "telegram": telegram.ok}
        return web.json_response(
            {name: "ok" if ok else "error" for name, ok in checks.items()},
            status=200 if all(checks.values()) else 503,
        )

    app = web.Application(client_max_size=MAX_UPDATE_BYTES)
    app.router.add_get("/healthz", live)
    app.router.add_get("/readyz", ready)
    if secret:
        SimpleRequestHandler(dispatcher, bot, secret_token=secret).register(app, WEBHOOK_PATH)
    return app
