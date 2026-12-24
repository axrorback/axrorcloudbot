from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError, TelegramNetworkError

from bot import notifications
from bot.notifications import GROUP, STREAM
from tests.conftest import ADMIN_ID


async def pending(redis):
    return (await redis.xpending(STREAM, GROUP))["pending"]


def url(message):
    button = message.reply_markup.inline_keyboard[0][0]
    return button.web_app.url if button.web_app else button.url


async def test_admin_hears_about_new_requests(harness):
    await harness.notify("ticket.created", subject="<script>")
    await harness.notifier.poll()
    (message,) = harness.sent
    assert message.chat_id == ADMIN_ID
    assert "Yangi murojaat" in message.text and "&lt;script&gt;" in message.text
    assert url(message) == "https://admin.test/tickets/t1"
    assert await pending(harness.redis) == 0


async def test_user_hears_about_answers_in_their_language(harness):
    account = harness.identity.add(7, language="en")
    recipient = {"kind": "user", "user_id": account.id}
    await harness.notify("ticket.answered", recipient)
    await harness.notify("ticket.status_changed", recipient, status="waiting_for_user")
    await harness.notifier.poll()
    first, second = harness.sent
    assert first.chat_id == 7 and "was answered" in first.text and "Answer" in first.text
    assert url(first) == "https://app.test/support/t1"
    assert "Waiting for you" in second.text


async def test_backup_failure_is_reported(harness):
    await harness.notify("backup.failed", error="pg_dump", at="now", ticket_id="")
    await harness.notifier.poll()
    assert "pg_dump" in harness.sent[0].text and harness.sent[0].reply_markup is None


async def test_duplicates_are_sent_once(harness):
    notification_id = await harness.notify()
    await harness.notify(notification_id=notification_id)
    await harness.notifier.poll()
    assert len(harness.sent) == 1 and await pending(harness.redis) == 0


async def test_blocked_and_unknown_users_get_nothing(harness):
    account = harness.identity.add(7, status="blocked")
    await harness.notify(recipient={"kind": "user", "user_id": account.id})
    await harness.notify(recipient={"kind": "user", "user_id": "unknown"})
    await harness.notifier.poll()
    assert not harness.sent and await pending(harness.redis) == 0


async def test_user_who_stopped_the_bot_is_recorded(harness):
    account = harness.identity.add(7)
    harness.session.errors = [lambda m: TelegramForbiddenError(m, "bot was blocked by the user")]
    await harness.notify(recipient={"kind": "user", "user_id": account.id})
    await harness.notifier.poll()
    assert harness.identity.delivery == {account.id: False}
    assert await pending(harness.redis) == 0


async def test_network_failure_is_retried(harness, monkeypatch):
    monkeypatch.setattr(notifications, "RETRY_IDLE_MS", 0)
    harness.session.errors = [lambda m: TelegramNetworkError(m, "timeout")]
    await harness.notify()
    await harness.notifier.poll()
    assert not harness.sent and await pending(harness.redis) == 1
    await harness.notifier.poll()
    assert len(harness.sent) == 1 and await pending(harness.redis) == 0


async def test_identity_outage_keeps_the_notification(harness, monkeypatch):
    monkeypatch.setattr(notifications, "RETRY_IDLE_MS", 0)
    account = harness.identity.add(7)
    harness.identity.down = True
    await harness.notify(recipient={"kind": "user", "user_id": account.id})
    await harness.notifier.poll()
    harness.identity.down = False
    await harness.notifier.poll()
    assert len(harness.sent) == 1


async def test_refused_and_malformed_messages_do_not_block_the_queue(harness):
    harness.session.errors = [lambda m: TelegramBadRequest(m, "chat not found")]
    await harness.notify()
    await harness.redis.xadd(STREAM, {"data": "not json"})
    await harness.redis.xadd(
        STREAM, {"data": '{"id":"1","type":"nope","recipient":{},"payload":{}}'}
    )
    await harness.notify("ticket.created")
    await harness.notifier.poll()
    assert len(harness.sent) == 1 and await pending(harness.redis) == 0
