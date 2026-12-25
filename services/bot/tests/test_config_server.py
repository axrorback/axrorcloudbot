import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot import config, texts
from bot.server import WEBHOOK_PATH, TelegramStatus, build_app

VALID = {
    "APP_ENV": "production",
    "BOT_MODE": "webhook",
    "TELEGRAM_BOT_TOKEN": "1:x",
    "TELEGRAM_WEBHOOK_SECRET": "s" * 32,
    "TELEGRAM_ADMIN_ID": "5",
    "PUBLIC_WEB_URL": "https://app.test/",
    "PUBLIC_ADMIN_URL": "https://admin.test",
    "IDENTITY_URL": "http://identity:8000",
    "INTERNAL_TOKEN_BOT": "t" * 32,
    "REDIS_HOST": "redis",
    "REDIS_PASSWORD": "p@ss",
}


@pytest.fixture
def environment(monkeypatch):
    for name, value in VALID.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setenv("REDIS_PORT", "6379")
    return monkeypatch


def test_valid_configuration(environment):
    loaded = config.load()
    assert loaded.webhook_url == "https://app.test/telegram/webhook"
    assert "p%40ss" in loaded.redis_url


def test_every_problem_is_reported(environment):
    environment.delenv("TELEGRAM_BOT_TOKEN")
    environment.setenv("TELEGRAM_ADMIN_ID", "me")
    environment.setenv("PUBLIC_WEB_URL", "http://app.test")
    environment.setenv("BOT_MODE", "polling")
    with pytest.raises(config.ConfigError) as error:
        config.load()
    for name in ("TELEGRAM_BOT_TOKEN", "TELEGRAM_ADMIN_ID", "PUBLIC_WEB_URL", "BOT_MODE"):
        assert name in str(error.value)


def test_languages_have_the_same_texts():
    uz, en = texts.LANGUAGES["uz"], texts.LANGUAGES["en"]
    assert uz.keys() == en.keys() and uz["status"].keys() == en["status"].keys()


async def test_webhook_requires_the_secret(harness):
    telegram = TelegramStatus(harness.bot)
    app = build_app(
        harness.bot, harness.dispatcher, harness.redis, harness.notifier, telegram, "secret"
    )
    async with TestClient(TestServer(app)) as client:
        update = {"update_id": 1}
        assert (await client.post(WEBHOOK_PATH, json=update)).status == 401
        header = {"X-Telegram-Bot-Api-Secret-Token": "secret"}
        assert (await client.post(WEBHOOK_PATH, json=update, headers=header)).status == 200
        assert (await client.get("/healthz")).status == 200
        assert (await client.get("/readyz")).status == 503  # Telegram not checked yet
        telegram.ok = True
        assert (await client.get("/readyz")).status == 200
