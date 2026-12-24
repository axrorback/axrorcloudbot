import asyncio
import logging
import signal
import socket
import sys

import aiohttp
from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.client.telegram import TelegramAPIServer
from aiogram.enums import ParseMode
from aiogram.types import BotCommand, LinkPreviewOptions, MenuButtonWebApp, WebAppInfo
from aiohttp import web
from redis.asyncio import Redis

from bot import config as configuration
from bot import logs, notifications
from bot.config import Config, ConfigError
from bot.handlers import build_router
from bot.identity import IdentityClient
from bot.keyboards import Keyboards
from bot.middlewares import FloodMiddleware
from bot.notifications import Notifier
from bot.server import TelegramStatus, build_app
from bot.texts import DEFAULT_LANGUAGE, LANGUAGES, text

logger = logging.getLogger("bot")


async def configure_telegram(bot: Bot, config: Config, updates: list[str]) -> None:
    """Commands, menu button and webhook. Retries until Telegram accepts them, so
    the notification loop and health endpoints do not depend on it."""
    delay = 2
    while True:
        try:
            for language in LANGUAGES:
                commands = [
                    BotCommand(command="start", description=text(language, "cmd_start")),
                    BotCommand(command="help", description=text(language, "cmd_help")),
                ]
                code = None if language == DEFAULT_LANGUAGE else language
                await bot.set_my_commands(commands, language_code=code)
            if config.web_url.startswith("https://"):
                await bot.set_chat_menu_button(
                    menu_button=MenuButtonWebApp(
                        text=text(DEFAULT_LANGUAGE, "menu_button"),
                        web_app=WebAppInfo(url=config.web_url + "/"),
                    )
                )
            if config.mode == "webhook":
                await bot.set_webhook(
                    config.webhook_url,
                    secret_token=config.webhook_secret,
                    allowed_updates=updates,
                    max_connections=40,
                )
            else:
                await bot.delete_webhook()
            logger.info("Telegram is configured", extra={"mode": config.mode})
            return
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Telegram setup failed, retrying: %s", type(exc).__name__)
            await asyncio.sleep(delay)
            delay = min(delay * 2, 60)


async def poll_updates(bot: Bot, dispatcher: Dispatcher, updates: list[str]) -> None:
    """Long polling. aiogram gives up when Telegram is down at the start; this does not."""
    while True:
        try:
            await dispatcher.start_polling(
                bot, allowed_updates=updates, handle_signals=False, close_bot_session=False
            )
            return
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("polling failed, retrying: %s", type(exc).__name__)
            await asyncio.sleep(5)


async def run(config: Config) -> None:
    redis = Redis.from_url(
        config.redis_url,
        decode_responses=True,
        socket_connect_timeout=5,
        # Must exceed the time the notification loop blocks while it waits for work.
        socket_timeout=notifications.BLOCK_MS / 1000 + 10,
    )
    await redis.ping()
    logging.getLogger().addHandler(logs.SystemEventHandler(redis))
    bot = Bot(
        config.token,
        session=AiohttpSession(api=TelegramAPIServer.from_base(config.api_url)),
        default=DefaultBotProperties(
            parse_mode=ParseMode.HTML, link_preview=LinkPreviewOptions(is_disabled=True)
        ),
    )
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)

    async with aiohttp.ClientSession() as session:
        identity = IdentityClient(session, config.identity_url, config.identity_token)
        keyboards = Keyboards(config.web_url, config.admin_url)
        dispatcher = Dispatcher()
        dispatcher.include_router(build_router(identity, keyboards, FloodMiddleware(redis)))
        updates = dispatcher.resolve_used_update_types()
        notifier = Notifier(
            bot, redis, identity, keyboards, config.admin_id, consumer=socket.gethostname()
        )
        telegram = TelegramStatus(bot)

        secret = config.webhook_secret if config.mode == "webhook" else None
        app = build_app(bot, dispatcher, redis, notifier, telegram, secret)
        runner = web.AppRunner(app)
        await runner.setup()
        await web.TCPSite(runner, port=config.port).start()

        tasks = [
            asyncio.create_task(notifier.run()),
            asyncio.create_task(telegram.run()),
            asyncio.create_task(configure_telegram(bot, config, updates)),
        ]
        if config.mode == "polling":
            tasks.append(asyncio.create_task(poll_updates(bot, dispatcher, updates)))
        logger.info("bot started", extra={"mode": config.mode, "port": config.port})
        await stop.wait()

        logger.info("bot is stopping")
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await runner.cleanup()
    await bot.session.close()
    await redis.aclose()


def main() -> None:
    try:
        config = configuration.load()
    except ConfigError as exc:
        sys.exit(str(exc))
    logs.setup(config.log_level)
    asyncio.run(run(config))


if __name__ == "__main__":
    main()
