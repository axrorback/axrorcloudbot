"""Business rules for accounts. Views stay thin and call these."""

from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied, ValidationError

from accounts import lockout, tokens
from accounts.models import Client, Role, Status, User
from accounts.roles import outranks
from accounts.telegram import TelegramUser
from common.errors import AccountBlocked, Conflict
from events import outbox
from profiles.models import Language, Profile

# Checked when the account does not exist, so both paths take the same time.
_DUMMY_HASH = make_password("timing-equalizer")


@transaction.atomic
def upsert_telegram_user(data: TelegramUser, *, from_bot: bool = False) -> tuple[User, bool]:
    now = timezone.now()
    values = {
        "telegram_username": data.username,
        "first_name": data.first_name,
        "last_name": data.last_name,
        "telegram_language": data.language_code,
        "is_premium": data.is_premium,
        "last_activity": now,
    }
    if data.photo_url:  # the bot never sends one, do not erase what the Mini App stored
        values["photo_url"] = data.photo_url
    if from_bot:
        values["can_receive_messages"] = True
    user, created = User.objects.update_or_create(
        telegram_id=data.id,
        defaults=values,
        create_defaults={**values, "telegram_id": data.id, "date_joined": now},
    )
    if created:
        Profile.objects.create(user=user, language=Language.from_telegram(data.language_code))
    return user, created


def sign_in_telegram(data: TelegramUser, request) -> tuple[User, tokens.IssuedTokens]:
    user, _ = upsert_telegram_user(data)
    if not user.is_active:
        raise AccountBlocked()
    issued = tokens.open_session(user, Client.MINIAPP, request.client_ip, _agent(request))
    return user, issued


def sign_in_admin(username: str, password: str, request) -> tuple[User, tokens.IssuedTokens]:
    ip = request.client_ip
    lockout.assert_allowed(username, ip)
    user = User.objects.filter(username__iexact=username).first()
    valid = check_password(password, user.password if user else _DUMMY_HASH)
    if user is None or not valid or not user.is_staff_member:
        lockout.record_failure(username, ip)
        outbox.audit("auth.login_failed", user, request, metadata={"username": username[:64]})
        raise AuthenticationFailed("Wrong username or password.", code="invalid_credentials")
    if not user.is_active:
        raise AccountBlocked()
    lockout.reset(username, ip)
    with transaction.atomic():
        User.objects.filter(pk=user.pk).update(
            last_login=timezone.now(), last_activity=timezone.now()
        )
        issued = tokens.open_session(user, Client.ADMIN, ip, _agent(request))
        outbox.audit("auth.login", user, request, resource=("session", issued.session.pk))
    return user, issued


def sign_out(refresh: str, client: str, request) -> None:
    session = tokens.find_session(refresh, client)
    if session is None:
        return
    tokens.revoke_session(session)
    if client == Client.ADMIN:
        outbox.audit("auth.logout", session.user, request, resource=("session", session.pk))


def block(actor: User, target: User, reason: str, request) -> User:
    _assert_can_manage(actor, target)
    with transaction.atomic():
        target.status = Status.BLOCKED
        target.blocked_reason = reason
        target.save(update_fields=["status", "blocked_reason"])
        # Inside the transaction: if Redis is down the block fails visibly instead
        # of leaving valid access tokens behind.
        tokens.revoke_everything(target)
        outbox.audit(
            "user.blocked",
            actor,
            request,
            resource=("user", target.pk),
            metadata={"reason": reason},
        )
    return target


def unblock(actor: User, target: User, request) -> User:
    _assert_can_manage(actor, target)
    with transaction.atomic():
        target.status = Status.ACTIVE
        target.blocked_reason = ""
        target.save(update_fields=["status", "blocked_reason"])
        outbox.audit("user.unblocked", actor, request, resource=("user", target.pk))
    return target


def change_role(actor: User, target: User, role: str, request) -> User:
    _assert_can_manage(actor, target)
    _assert_can_grant(actor, role)
    previous = target.role
    if previous == role:
        return target
    with transaction.atomic():
        target.role = role
        target.save(update_fields=["role"])
        if role == Role.USER:
            tokens.revoke_everything(target)
        else:
            tokens.revoke_access_tokens(target)
        outbox.audit(
            "user.role_changed",
            actor,
            request,
            resource=("user", target.pk),
            metadata={"from": previous, "to": role},
        )
    return target


def create_staff(actor: User, data: dict, request) -> User:
    _assert_can_grant(actor, data["role"])
    user = User(
        username=data["username"],
        first_name=data["first_name"],
        last_name=data.get("last_name", ""),
        role=data["role"],
    )
    _set_password(user, data["password"])
    try:
        with transaction.atomic():
            user.save()
            Profile.objects.create(user=user)
            outbox.audit(
                "user.created",
                actor,
                request,
                resource=("user", user.pk),
                metadata={"role": user.role, "username": user.username},
            )
    except IntegrityError:
        raise Conflict("This username is already taken.") from None
    return user


def set_credentials(actor: User, target: User, username: str, password: str, request) -> User:
    """Gives an existing (usually Telegram) user a dashboard login."""
    _assert_can_manage(actor, target)
    if not target.is_staff_member:
        raise ValidationError({"role": "Give the user a staff role first."})
    target.username = username
    _set_password(target, password)
    try:
        with transaction.atomic():
            target.save(update_fields=["username", "password"])
            tokens.revoke_everything(target)
            outbox.audit("user.credentials_set", actor, request, resource=("user", target.pk))
    except IntegrityError:
        raise Conflict("This username is already taken.") from None
    return target


def change_own_password(user: User, current: str, new: str, session_id: str, request) -> None:
    lockout.assert_allowed(user.username or "", request.client_ip)
    if not user.check_password(current):
        lockout.record_failure(user.username or "", request.client_ip)
        raise ValidationError({"current_password": "Wrong password."})
    _set_password(user, new)
    with transaction.atomic():
        user.save(update_fields=["password"])
        tokens.revoke_everything(user, keep=session_id)
        outbox.audit("user.password_changed", user, request, resource=("user", user.pk))


def _set_password(user: User, password: str) -> None:
    try:
        validate_password(password, user)
    except DjangoValidationError as exc:
        raise ValidationError({"password": exc.messages}) from None
    user.set_password(password)


def _assert_can_manage(actor: User, target: User) -> None:
    if actor.pk == target.pk:
        raise PermissionDenied("You cannot change your own account here.")
    if not outranks(actor.role, target.role):
        raise PermissionDenied("This account has the same or a higher role than yours.")


def _assert_can_grant(actor: User, role: str) -> None:
    if role in (Role.ADMIN, Role.SUPER_ADMIN) and actor.role != Role.SUPER_ADMIN:
        raise PermissionDenied("Only a super admin can grant this role.")


def _agent(request) -> str:
    return request.headers.get("User-Agent", "")
