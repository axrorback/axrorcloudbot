"""The only place that knows what a role may do. Go receives permission codes."""

from accounts.models import Role

DASHBOARD_VIEW = "dashboard.view"
USERS_VIEW = "users.view"
USERS_BLOCK = "users.block"
USERS_ROLE = "users.role"
ARTICLES_WRITE = "articles.write"
ARTICLES_PUBLISH = "articles.publish"
ARTICLES_DELETE = "articles.delete"
TAXONOMY_MANAGE = "taxonomy.manage"
CONTENT_MANAGE = "content.manage"
TICKETS_VIEW = "tickets.view"
TICKETS_REPLY = "tickets.reply"
TICKETS_ASSIGN = "tickets.assign"
LOGS_VIEW = "logs.view"
SYSTEM_VIEW = "system.view"
SETTINGS_MANAGE = "settings.manage"

_SUPPORT = {DASHBOARD_VIEW, USERS_VIEW, TICKETS_VIEW, TICKETS_REPLY, TICKETS_ASSIGN}
_EDITOR = {DASHBOARD_VIEW, ARTICLES_WRITE, ARTICLES_PUBLISH, TAXONOMY_MANAGE, CONTENT_MANAGE}
_ADMIN = _SUPPORT | _EDITOR | {USERS_BLOCK, USERS_ROLE, ARTICLES_DELETE, LOGS_VIEW, SYSTEM_VIEW}

ROLE_PERMISSIONS: dict[str, frozenset[str]] = {
    Role.USER: frozenset(),
    Role.SUPPORT_MANAGER: frozenset(_SUPPORT),
    Role.EDITOR: frozenset(_EDITOR),
    Role.ADMIN: frozenset(_ADMIN),
    Role.SUPER_ADMIN: frozenset(_ADMIN | {SETTINGS_MANAGE}),
}

RANK = {
    Role.USER: 0,
    Role.SUPPORT_MANAGER: 1,
    Role.EDITOR: 1,
    Role.ADMIN: 2,
    Role.SUPER_ADMIN: 3,
}


def permissions_of(role: str) -> list[str]:
    return sorted(ROLE_PERMISSIONS[role])


def outranks(actor_role: str, target_role: str) -> bool:
    """Super admins may also manage each other; everyone else needs a higher rank."""
    return actor_role == Role.SUPER_ADMIN or RANK[actor_role] > RANK[target_role]
