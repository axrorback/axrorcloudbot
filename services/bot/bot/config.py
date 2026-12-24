"""Configuration from the environment. Every problem is reported at once."""

import os
from dataclasses import dataclass
from urllib.parse import quote


class ConfigError(Exception):
    pass


@dataclass(frozen=True)
class Config:
    env: str
    log_level: str
    mode: str
    port: int
    token: str
    webhook_secret: str
    admin_id: int
    web_url: str
    admin_url: str
    identity_url: str
    identity_token: str
    redis_url: str
    api_url: str

    @property
    def webhook_url(self) -> str:
        return f"{self.web_url}/telegram/webhook"


def load() -> Config:
    problems: list[str] = []

    def get(name: str, default: str | None = None) -> str:
        value = os.environ.get(name, "").strip()
        if value:
            return value
        if default is None:
            problems.append(f"{name} is required")
        return default or ""

    def number(name: str, default: str | None = None) -> int:
        raw = get(name, default)
        if raw.isdecimal() and int(raw) > 0:
            return int(raw)
        if raw:
            problems.append(f"{name} must be a positive number")
        return 0

    env = get("APP_ENV", "production")
    mode = get("BOT_MODE", "webhook")
    secret = get("TELEGRAM_WEBHOOK_SECRET", None if mode == "webhook" else "")
    internal = get("INTERNAL_TOKEN_BOT")
    password = get("REDIS_PASSWORD", None if env == "production" else "")
    auth = f":{quote(password, safe='')}@" if password else ""
    config = Config(
        env=env,
        log_level=get("LOG_LEVEL", "info"),
        mode=mode,
        port=number("BOT_WEBHOOK_PORT", "8070"),
        token=get("TELEGRAM_BOT_TOKEN"),
        webhook_secret=secret,
        admin_id=number("TELEGRAM_ADMIN_ID"),
        web_url=get("PUBLIC_WEB_URL").rstrip("/"),
        admin_url=get("PUBLIC_ADMIN_URL").rstrip("/"),
        identity_url=get("IDENTITY_URL").rstrip("/"),
        identity_token=internal,
        redis_url=f"redis://{auth}{get('REDIS_HOST')}:{number('REDIS_PORT', '6379')}/0",
        api_url=get("TELEGRAM_API_URL", "https://api.telegram.org").rstrip("/"),
    )
    if mode not in ("webhook", "polling"):
        problems.append("BOT_MODE must be webhook or polling")
    if env == "production":
        if mode == "polling":
            problems.append("BOT_MODE=polling is for development only")
        for name in ("PUBLIC_WEB_URL", "PUBLIC_ADMIN_URL"):
            if not os.environ.get(name, "").startswith("https://"):
                problems.append(f"{name} must start with https:// in production")
    if secret and len(secret) < 32:
        problems.append("TELEGRAM_WEBHOOK_SECRET must be at least 32 characters")
    if internal and len(internal) < 32:
        problems.append("INTERNAL_TOKEN_BOT must be at least 32 characters")
    if problems:
        raise ConfigError("Invalid configuration: " + "; ".join(problems))
    return config
