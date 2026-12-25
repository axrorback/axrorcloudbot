"""Every text the bot sends, in Uzbek and English."""

from html import escape

_UZ = {
    "welcome": (
        "<b>Assalomu alaykum, {name}!</b>\n\n"
        "Bu mening shaxsiy platformam. Bu yerda texnik maqolalarimni o‘qishingiz, tajribam va "
        "loyihalarim bilan tanishishingiz hamda dasturlash bo‘yicha savol yuborishingiz mumkin.\n\n"
        "Kerakli bo‘limni tanlang:"
    ),
    "help": (
        "<b>Yordam</b>\n\n/start — bosh menyu\n/help — shu yordam\n\n"
        "Maqolalar, profil va murojaatlar Mini App ichida ochiladi. "
        "Murojaatingizga javob kelganda shu yerda xabar beraman."
    ),
    "use_menu": (
        "Xabaringiz javobsiz qolmasligi uchun uni murojaat shaklida yuboring. "
        "Har bir murojaatga raqam beriladi va uning holatini kuzatib borasiz."
    ),
    "blocked": "Hisobingiz bloklangan. Platformadan foydalana olmaysiz.",
    "error": "Nimadir xato ketdi. Birozdan keyin qayta urinib ko‘ring.",
    "open": "Platformani ochish",
    "articles": "📚 Eksklyuziv maqolalar",
    "about": "👤 Men haqimda",
    "links": "🔗 Havolalar",
    "contact": "✉️ Murojaat yuborish",
    "view_ticket": "Murojaatni ochish",
    "menu_button": "Platforma",
    "cmd_start": "Bosh menyu",
    "cmd_help": "Yordam",
    "ticket.answered": (
        "<b>Murojaatingizga javob keldi</b>\n{number} · {subject}\n\n"
        "<blockquote>{excerpt}</blockquote>"
    ),
    "ticket.status_changed": (
        "<b>Murojaat holati o‘zgardi</b>\n{number} · {subject}\n\nYangi holat: <b>{status}</b>"
    ),
    "ticket.created": (
        "<b>Yangi murojaat</b>\n{number} · {subject}\nYuboruvchi: {from}\nTuri: {category}\n\n"
        "<blockquote>{excerpt}</blockquote>"
    ),
    "ticket.user_message": (
        "<b>Murojaatga yangi xabar</b>\n{number} · {subject}\nYuboruvchi: {from}\n\n"
        "<blockquote>{excerpt}</blockquote>"
    ),
    "ticket.assigned": "<b>Sizga murojaat biriktirildi</b>\n{number} · {subject}",
    "backup.failed": "<b>Zaxira nusxa olinmadi</b>\n{error}\nVaqti: {at}",
    "status": {
        "new": "Yangi",
        "in_review": "Ko‘rib chiqilmoqda",
        "in_progress": "Jarayonda",
        "waiting_for_user": "Sizdan javob kutilmoqda",
        "answered": "Javob berildi",
        "closed": "Yopildi",
        "rejected": "Rad etildi",
    },
}

_EN = {
    "welcome": (
        "<b>Hello, {name}!</b>\n\n"
        "This is my personal platform. Read my technical articles, learn about my experience and "
        "projects, or send me a programming question.\n\nChoose a section:"
    ),
    "help": (
        "<b>Help</b>\n\n/start — main menu\n/help — this message\n\n"
        "Articles, profile and requests open in the Mini App. "
        "I will write here when your request is answered."
    ),
    "use_menu": (
        "Please send this as a request so that it does not get lost. "
        "Every request gets a number and you can follow its status."
    ),
    "blocked": "Your account is blocked. You cannot use the platform.",
    "error": "Something went wrong. Please try again in a moment.",
    "open": "Open the platform",
    "articles": "📚 Exclusive articles",
    "about": "👤 About me",
    "links": "🔗 Links",
    "contact": "✉️ Submit a request",
    "view_ticket": "Open the request",
    "menu_button": "Platform",
    "cmd_start": "Main menu",
    "cmd_help": "Help",
    "ticket.answered": (
        "<b>Your request was answered</b>\n{number} · {subject}\n\n"
        "<blockquote>{excerpt}</blockquote>"
    ),
    "ticket.status_changed": (
        "<b>Request status changed</b>\n{number} · {subject}\n\nNew status: <b>{status}</b>"
    ),
    "ticket.created": (
        "<b>New request</b>\n{number} · {subject}\nFrom: {from}\nCategory: {category}\n\n"
        "<blockquote>{excerpt}</blockquote>"
    ),
    "ticket.user_message": (
        "<b>New message on a request</b>\n{number} · {subject}\nFrom: {from}\n\n"
        "<blockquote>{excerpt}</blockquote>"
    ),
    "ticket.assigned": "<b>A request was assigned to you</b>\n{number} · {subject}",
    "backup.failed": "<b>The database backup failed</b>\n{error}\nTime: {at}",
    "status": {
        "new": "New",
        "in_review": "In review",
        "in_progress": "In progress",
        "waiting_for_user": "Waiting for you",
        "answered": "Answered",
        "closed": "Closed",
        "rejected": "Rejected",
    },
}

LANGUAGES = {"uz": _UZ, "en": _EN}
DEFAULT_LANGUAGE = "uz"


def language_of(code: str | None) -> str:
    """Same rule as Django's Language.from_telegram."""
    return "uz" if not code or code.lower().startswith("uz") else "en"


def text(language: str, key: str, **values: str) -> str:
    """A text with its values escaped for Telegram's HTML mode."""
    table = LANGUAGES.get(language, _UZ)
    if "status" in values:
        values["status"] = table["status"].get(values["status"], values["status"])
    return table[key].format_map({k: escape(str(v), quote=False) for k, v in values.items()})
