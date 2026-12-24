"""Access tokens, refresh sessions and revocation. Contract: ARCHITECTURE.md section 4."""

import hashlib
import secrets
import time
from dataclasses import dataclass

import jwt
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed

from accounts.models import Client, Session, User
from accounts.roles import permissions_of
from common.errors import AccountBlocked
from common.redis import client as redis_client

ALGORITHM = "HS256"


@dataclass(frozen=True)
class IssuedTokens:
    access: str
    refresh: str | None  # None: the caller keeps the cookie it already has
    session: Session


def open_session(user: User, client: str, ip: str, user_agent: str) -> IssuedTokens:
    refresh = secrets.token_urlsafe(32)
    session = Session.objects.create(
        user=user,
        client=client,
        token_hash=_hash(refresh),
        expires_at=timezone.now() + settings.SESSION_LIFETIME[client],
        ip=ip or None,
        user_agent=user_agent[:255],
    )
    return IssuedTokens(issue_access(user, session), refresh, session)


def rotate(refresh: str, client: str) -> IssuedTokens:
    """Exchanges a refresh token. A token that was already exchanged closes the session."""
    digest = _hash(refresh)
    reused = None
    with transaction.atomic():
        sessions = Session.objects.select_for_update(of=("self",)).select_related("user")
        session = sessions.filter(token_hash=digest, client=client).first()
        replacement = None
        if session is None:
            session = sessions.filter(previous_token_hash=digest, client=client).first()
            if session is None:
                raise AuthenticationFailed("Session not found.")
            if timezone.now() - session.rotated_at > settings.REFRESH_REUSE_GRACE:
                reused = session
        if reused is None:
            _assert_usable(session)
            now = timezone.now()
            if session.token_hash == digest:
                replacement = secrets.token_urlsafe(32)
                session.previous_token_hash = digest
                session.token_hash = _hash(replacement)
                session.rotated_at = now
                session.save(update_fields=["previous_token_hash", "token_hash", "rotated_at"])
            User.objects.filter(pk=session.user_id).update(last_activity=now)
    if reused is not None:  # outside the transaction, so that raising cannot undo it
        revoke_session(reused)
        raise AuthenticationFailed("Session was closed.", code="token_revoked")
    return IssuedTokens(issue_access(session.user, session), replacement, session)


def find_session(refresh: str, client: str) -> Session | None:
    return (
        Session.objects.select_related("user")
        .filter(token_hash=_hash(refresh), client=client, revoked_at=None)
        .first()
    )


def issue_access(user: User, session: Session) -> str:
    now_ms = time.time_ns() // 1_000_000
    now = now_ms // 1000
    # Staff permissions exist only in dashboard sessions.
    perms = permissions_of(user.role) if session.client == Client.ADMIN else []
    claims = {
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        "sub": str(user.pk),
        "sid": str(session.pk),
        "client": session.client,
        "role": user.role,
        "perms": perms,
        "name": user.display_name,
        "username": user.telegram_username or user.username or "",
        "iat": now,
        "iat_ms": now_ms,
        "exp": now + int(settings.JWT_ACCESS_TTL.total_seconds()),
    }
    return jwt.encode(claims, settings.JWT_SECRET_KEY, algorithm=ALGORITHM)


def decode_access(token: str) -> dict:
    try:
        claims = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[ALGORITHM],
            audience=settings.JWT_AUDIENCE,
            issuer=settings.JWT_ISSUER,
            options={"require": ["exp", "iat", "sub", "iss", "aud", "sid", "iat_ms", "client"]},
        )
    except jwt.ExpiredSignatureError:
        raise AuthenticationFailed("Access token has expired.", code="token_expired") from None
    except jwt.InvalidTokenError:
        raise AuthenticationFailed("Access token is not valid.") from None
    user_mark, session_mark = redis_client().mget(
        _user_key(claims["sub"]), _session_key(claims["sid"])
    )
    if session_mark or (user_mark and claims["iat_ms"] < int(user_mark)):
        raise AuthenticationFailed("Access token was revoked.", code="token_revoked")
    return claims


def revoke_session(session: Session) -> None:
    Session.objects.filter(pk=session.pk, revoked_at=None).update(revoked_at=timezone.now())
    redis_client().set(_session_key(session.pk), "1", ex=_marker_ttl())


def revoke_access_tokens(user: User) -> None:
    """Invalidates every access token issued so far. Sessions stay open."""
    redis_client().set(_user_key(user.pk), time.time_ns() // 1_000_000, ex=_marker_ttl())


def revoke_everything(user: User, keep: str | None = None) -> None:
    sessions = Session.objects.filter(user=user, revoked_at=None)
    if keep:
        sessions = sessions.exclude(pk=keep)
    sessions.update(revoked_at=timezone.now())
    revoke_access_tokens(user)


def _assert_usable(session: Session) -> None:
    if session.revoked_at or session.expires_at <= timezone.now():
        raise AuthenticationFailed("Session has ended.", code="token_expired")
    if not session.user.is_active:
        raise AccountBlocked()


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _marker_ttl() -> int:
    return int(settings.JWT_ACCESS_TTL.total_seconds()) + 60


def _user_key(user_id) -> str:
    return f"auth:revoked:user:{user_id}"


def _session_key(session_id) -> str:
    return f"auth:revoked:sid:{session_id}"
