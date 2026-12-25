import asyncio

import pytest

from bot import main


class FlakyDispatcher:
    def __init__(self):
        self.starts = 0

    async def start_polling(self, *_args, **_kwargs):
        self.starts += 1
        if self.starts < 3:
            raise ConnectionError("Telegram is down")
        await asyncio.Event().wait()


async def test_polling_survives_telegram_being_down_at_startup(monkeypatch):
    real_sleep = asyncio.sleep
    monkeypatch.setattr(main.asyncio, "sleep", lambda _delay: real_sleep(0))
    dispatcher = FlakyDispatcher()
    task = asyncio.create_task(main.poll_updates(None, dispatcher, []))
    for _ in range(20):
        await real_sleep(0)
    assert dispatcher.starts == 3
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
