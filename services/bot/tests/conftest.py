import json
import os
import uuid
from datetime import UTC, datetime

import pytest
from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.client.session.base import BaseSession
from aiogram.methods import GetMe, SendMessage
from aiogram.types import Chat, Message, Update, User
from redis.asyncio import Redis

from bot.handlers import build_router
from bot.identity import Account, IdentityError
from bot.keyboards import Keyboards
from bot.middlewares import FloodMiddleware
from bot.notifications import STREAM, Notifier

ADMIN_ID = 1


class FakeSession(BaseSession):
    """Records Telegram calls. errors are raised one per call, in order."""

    def __init__(self):
        super().__init__()
        self.sent: list = []
        self.errors: list = []

    async def make_request(self, bot, method, timeout=None):  # noqa: ASYNC109
        if self.errors:
            raise self.errors.pop(0)(method)
        self.sent.append(method)
        if isinstance(method, SendMessage):
            chat = Chat(id=method.chat_id, type="private")
            return Message(message_id=1, date=datetime.now(UTC), chat=chat)
        if isinstance(method, GetMe):
            return User(id=1, is_bot=True, first_name="bot", username="bot")
        return True

    async def close(self):
        pass

    async def stream_content(self, *args, **kwargs):
        yield b""


class FakeIdentity:
    def __init__(self):
        self.accounts: dict[int, Account] = {}
        self.synced: list[User] = []
        self.delivery: dict[str, bool] = {}
        self.down = False

    def add(self, telegram_id: int, **changes) -> Account:
        values = {
            "id": str(uuid.uuid4()),
            "telegram_id": telegram_id,
            "display_name": "Ali",
            "language": "uz",
            "status": "active",
            "can_receive_messages": True,
        }
        self.accounts[telegram_id] = Account(**{**values, **changes})
        return self.accounts[telegram_id]

    async def sync(self, user):
        if self.down:
            raise IdentityError("down")
        self.synced.append(user)
        return self.accounts.get(user.id) or self.add(user.id, display_name=user.first_name)

    async def user(self, user_id):
        if self.down:
            raise IdentityError("down")
        return next((a for a in self.accounts.values() if a.id == user_id), None)

    async def set_delivery(self, user_id, possible):
        self.delivery[user_id] = possible


@pytest.fixture
async def redis():
    url = (
        f"redis://{os.environ.get('REDIS_HOST', '127.0.0.1')}:{os.environ.get('REDIS_PORT', 6379)}"
    )
    client = Redis.from_url(url + "/9", decode_responses=True)
    await client.flushdb()
    yield client
    await client.aclose()


class Harness:
    def __init__(self, redis: Redis):
        self.redis = redis
        self.session = FakeSession()
        self.bot = Bot(
            "123:test", session=self.session, default=DefaultBotProperties(parse_mode="HTML")
        )
        self.identity = FakeIdentity()
        self.keyboards = Keyboards("https://app.test", "https://admin.test")
        self.dispatcher = Dispatcher()
        self.dispatcher.include_router(
            build_router(self.identity, self.keyboards, FloodMiddleware(redis))
        )
        self.notifier = Notifier(
            self.bot, redis, self.identity, self.keyboards, ADMIN_ID, consumer="test"
        )

    @property
    def sent(self) -> list[SendMessage]:
        return [m for m in self.session.sent if isinstance(m, SendMessage)]

    async def message(self, text: str, user_id: int = 7, chat_type="private", language="uz"):
        user = User(id=user_id, is_bot=False, first_name="Ali", language_code=language)
        chat = Chat(id=user_id if chat_type == "private" else -5, type=chat_type)
        message = Message(
            message_id=1, date=datetime.now(UTC), chat=chat, from_user=user, text=text
        )
        await self.dispatcher.feed_update(self.bot, Update(update_id=1, message=message))

    async def notify(self, kind="ticket.answered", recipient=None, notification_id=None, **payload):
        data = {
            "id": notification_id or str(uuid.uuid4()),
            "type": kind,
            "recipient": recipient or {"kind": "admin"},
            "payload": {
                "ticket_id": "t1",
                "number": "T-2026-000001",
                "subject": "Help",
                "status": "answered",
                "excerpt": "Answer",
                "from": "Ali",
                "category": "go",
                **payload,
            },
        }
        await self.redis.xadd(STREAM, {"data": json.dumps(data)})
        return data["id"]


@pytest.fixture
async def harness(redis):
    return Harness(redis)
