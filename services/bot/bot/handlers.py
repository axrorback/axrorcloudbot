import logging

from aiogram import F, Router
from aiogram.filters import (
    IS_MEMBER,
    IS_NOT_MEMBER,
    ChatMemberUpdatedFilter,
    Command,
    CommandStart,
)
from aiogram.types import ChatMemberUpdated, ErrorEvent, Message

from bot.identity import Account, IdentityClient, IdentityError
from bot.keyboards import Keyboards
from bot.middlewares import AccountMiddleware, FloodMiddleware
from bot.texts import language_of, text

logger = logging.getLogger(__name__)


def build_router(identity: IdentityClient, keyboards: Keyboards, flood: FloodMiddleware) -> Router:
    router = Router(name="main")
    router.message.filter(F.chat.type == "private")
    router.my_chat_member.filter(F.chat.type == "private")
    router.message.middleware(flood)
    router.message.middleware(AccountMiddleware(identity))

    @router.message(CommandStart())
    async def start(message: Message, language: str, account: Account | None) -> None:
        name = account.display_name if account else message.from_user.first_name
        greeting = text(language, "welcome", name=name)
        await message.answer(greeting, reply_markup=keyboards.menu(language))

    @router.message(Command("help"))
    async def show_help(message: Message, language: str) -> None:
        await message.answer(text(language, "help"), reply_markup=keyboards.menu(language))

    @router.message()
    async def anything_else(message: Message, language: str) -> None:
        answer = text(language, "use_menu")
        await message.answer(answer, reply_markup=keyboards.contact(language))

    @router.my_chat_member(ChatMemberUpdatedFilter(IS_MEMBER >> IS_NOT_MEMBER))
    async def stopped(event: ChatMemberUpdated) -> None:
        await set_delivery(event, possible=False)

    @router.my_chat_member(ChatMemberUpdatedFilter(IS_NOT_MEMBER >> IS_MEMBER))
    async def restarted(event: ChatMemberUpdated) -> None:
        await set_delivery(event, possible=True)

    async def set_delivery(event: ChatMemberUpdated, *, possible: bool) -> None:
        try:
            account = await identity.sync(event.from_user)
            await identity.set_delivery(account.id, possible)
        except IdentityError:
            logger.exception("could not store the delivery state")

    @router.error()
    async def failed(event: ErrorEvent) -> bool:
        logger.error("update handling failed", exc_info=event.exception)
        message = event.update.message
        if message is not None and message.from_user is not None:
            try:
                await message.answer(text(language_of(message.from_user.language_code), "error"))
            except Exception:
                logger.warning("could not tell the user about an error")
        return True

    return router
