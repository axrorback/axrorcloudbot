from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo

from bot.texts import text


class Keyboards:
    """Telegram accepts only https addresses in buttons, so with a local http
    address (development) keyboards are left out instead of failing the message."""

    def __init__(self, web_url: str, admin_url: str):
        self.web_url = web_url
        self.admin_url = admin_url

    def _app(self, label: str, path: str) -> InlineKeyboardButton:
        return InlineKeyboardButton(text=label, web_app=WebAppInfo(url=self.web_url + path))

    @property
    def has_app(self) -> bool:
        return self.web_url.startswith("https://")

    def menu(self, language: str) -> InlineKeyboardMarkup | None:
        if not self.has_app:
            return None
        return InlineKeyboardMarkup(
            inline_keyboard=[
                [self._app(text(language, "articles"), "/articles")],
                [
                    self._app(text(language, "about"), "/about"),
                    self._app(text(language, "links"), "/links"),
                ],
                [self._app(text(language, "contact"), "/support/new")],
                [self._app(text(language, "open"), "/")],
            ]
        )

    def contact(self, language: str) -> InlineKeyboardMarkup | None:
        if not self.has_app:
            return None
        return InlineKeyboardMarkup(
            inline_keyboard=[[self._app(text(language, "contact"), "/support/new")]]
        )

    def ticket(self, language: str, ticket_id: str) -> InlineKeyboardMarkup | None:
        if not self.has_app:
            return None
        button = self._app(text(language, "view_ticket"), f"/support/{ticket_id}")
        return InlineKeyboardMarkup(inline_keyboard=[[button]])

    def admin_ticket(self, language: str, ticket_id: str) -> InlineKeyboardMarkup | None:
        if not self.admin_url.startswith("https://"):
            return None
        url = f"{self.admin_url}/tickets/{ticket_id}"
        button = InlineKeyboardButton(text=text(language, "view_ticket"), url=url)
        return InlineKeyboardMarkup(inline_keyboard=[[button]])
