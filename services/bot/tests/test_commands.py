from datetime import UTC, datetime

from aiogram.types import (
    Chat,
    ChatMemberBanned,
    ChatMemberMember,
    ChatMemberUpdated,
    Update,
    User,
)


def buttons(message):
    return [b for row in message.reply_markup.inline_keyboard for b in row]


async def test_start_registers_and_shows_the_menu(harness):
    await harness.message("/start")
    assert [u.id for u in harness.identity.synced] == [7]
    (reply,) = harness.sent
    assert "Assalomu alaykum, Ali" in reply.text
    paths = [b.web_app.url.removeprefix("https://app.test") for b in buttons(reply)]
    assert paths == ["/articles", "/about", "/links", "/support/new", "/"]
    labels = " ".join(b.text.lower() for b in buttons(reply))
    assert "to‘lov" not in labels and "reklama" not in labels


async def test_stored_language_wins_over_telegram(harness):
    harness.identity.add(7, language="en")
    await harness.message("/start", language="uz")
    assert "Hello, Ali" in harness.sent[0].text


async def test_names_are_escaped(harness):
    harness.identity.add(7, display_name="<b>x</b>&")
    await harness.message("/start")
    assert "&lt;b&gt;x&lt;/b&gt;&amp;" in harness.sent[0].text


async def test_other_messages_point_to_the_request_form(harness):
    await harness.message("salom, savolim bor")
    assert buttons(harness.sent[0])[0].web_app.url.endswith("/support/new")


async def test_blocked_user_gets_only_a_notice(harness):
    harness.identity.add(7, status="blocked")
    await harness.message("/start")
    (reply,) = harness.sent
    assert "bloklangan" in reply.text and reply.reply_markup is None


async def test_menu_works_while_identity_is_down(harness):
    harness.identity.down = True
    await harness.message("/start", language="en")
    assert "Hello, Ali" in harness.sent[0].text


async def test_groups_are_ignored(harness):
    await harness.message("/start", chat_type="group")
    assert not harness.session.sent and not harness.identity.synced


async def test_flood_is_dropped(harness):
    for _ in range(25):
        await harness.message("x")
    assert len(harness.sent) <= 40 and len(harness.identity.synced) in range(20, 41)


async def test_handler_error_is_answered(harness):
    class Boom(Exception):
        pass

    harness.session.errors = [lambda method: Boom()]
    await harness.message("/start")
    assert "xato" in harness.sent[0].text


async def test_stopping_the_bot_is_recorded(harness):
    account = harness.identity.add(7)
    user = User(id=7, is_bot=False, first_name="Ali")
    me = User(id=123, is_bot=True, first_name="bot")
    member = ChatMemberMember(user=me)
    banned = ChatMemberBanned(user=me, until_date=datetime.now(UTC))
    for old, new, expected in ((member, banned, False), (banned, member, True)):
        event = ChatMemberUpdated(
            chat=Chat(id=7, type="private"),
            from_user=user,
            date=datetime.now(UTC),
            old_chat_member=old,
            new_chat_member=new,
        )
        await harness.dispatcher.feed_update(harness.bot, Update(update_id=2, my_chat_member=event))
        assert harness.identity.delivery[account.id] is expected
