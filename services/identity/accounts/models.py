import uuid

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower
from django.utils import timezone


class Role(models.TextChoices):
    USER = "user", "User"
    SUPPORT_MANAGER = "support_manager", "Support manager"
    EDITOR = "editor", "Editor"
    ADMIN = "admin", "Admin"
    SUPER_ADMIN = "super_admin", "Super admin"


class Status(models.TextChoices):
    ACTIVE = "active", "Active"
    BLOCKED = "blocked", "Blocked"


class Client(models.TextChoices):
    MINIAPP = "miniapp", "Mini App"
    ADMIN = "admin", "Admin dashboard"


class User(AbstractBaseUser):
    """A person. Telegram users have a telegram_id, dashboard staff a username."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid7, editable=False)
    username = models.CharField(max_length=64, unique=True, null=True, blank=True)
    telegram_id = models.BigIntegerField(unique=True, null=True, blank=True)
    telegram_username = models.CharField(max_length=64, blank=True)
    first_name = models.CharField(max_length=128, blank=True)
    last_name = models.CharField(max_length=128, blank=True)
    photo_url = models.URLField(max_length=512, blank=True)
    telegram_language = models.CharField(max_length=16, blank=True)
    is_premium = models.BooleanField(default=False)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.USER)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    blocked_reason = models.CharField(max_length=255, blank=True)
    # False once Telegram reports that the user stopped the bot.
    can_receive_messages = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)
    last_activity = models.DateTimeField(default=timezone.now)

    objects = BaseUserManager()

    USERNAME_FIELD = "username"

    class Meta:
        constraints = [
            models.UniqueConstraint(Lower("username"), name="user_username_ci_unique"),
            models.CheckConstraint(
                condition=Q(telegram_id__isnull=False) | Q(username__isnull=False),
                name="user_has_identity",
            ),
            models.CheckConstraint(condition=Q(role__in=Role.values), name="user_role_valid"),
            models.CheckConstraint(condition=Q(status__in=Status.values), name="user_status_valid"),
        ]
        indexes = [
            models.Index(fields=["-date_joined", "id"], name="user_joined_idx"),
            models.Index(fields=["-last_activity", "id"], name="user_activity_idx"),
            models.Index(fields=["role", "status"], name="user_role_status_idx"),
        ]

    def __str__(self):
        return self.display_name

    @property
    def is_active(self) -> bool:
        return self.status == Status.ACTIVE

    @property
    def is_staff_member(self) -> bool:
        return self.role != Role.USER

    @property
    def display_name(self) -> str:
        full = f"{self.first_name} {self.last_name}".strip()
        return full or self.username or self.telegram_username or f"User {str(self.pk)[-6:]}"


class Session(models.Model):
    """One signed-in client. The refresh token itself is never stored."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid7, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="sessions")
    client = models.CharField(max_length=10, choices=Client.choices)
    token_hash = models.CharField(max_length=64, unique=True)
    previous_token_hash = models.CharField(max_length=64, blank=True, db_index=True)
    rotated_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(db_index=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=255, blank=True)

    class Meta:
        indexes = [models.Index(fields=["user", "-created_at"], name="session_user_idx")]

    def __str__(self):
        return f"{self.client} session {self.pk}"
