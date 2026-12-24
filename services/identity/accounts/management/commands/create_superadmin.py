import getpass
import os

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import Role, User
from accounts.serializers import username_validator
from profiles.models import Profile


class Command(BaseCommand):
    help = "Creates the first super admin. Prompts for a password or reads SUPERADMIN_PASSWORD."

    def add_arguments(self, parser):
        parser.add_argument("username")
        parser.add_argument("--name", default="", help="Display name")
        parser.add_argument("--telegram-id", type=int, help="Attach to this Telegram account")

    @transaction.atomic
    def handle(self, *args, username, name, telegram_id, **options):
        try:
            username_validator(username)
        except ValidationError as exc:
            raise CommandError(exc.messages[0]) from None
        if User.objects.filter(username__iexact=username).exists():
            raise CommandError(f"{username} already exists")

        user = User.objects.filter(telegram_id=telegram_id).first() if telegram_id else None
        user = user or User(telegram_id=telegram_id)
        user.username = username
        user.role = Role.SUPER_ADMIN
        user.first_name = name or user.first_name or username

        password = os.environ.get("SUPERADMIN_PASSWORD") or getpass.getpass("Password: ")
        try:
            validate_password(password, user)
        except ValidationError as exc:
            raise CommandError(" ".join(exc.messages)) from None
        user.set_password(password)
        user.save()
        Profile.objects.get_or_create(user=user)
        self.stdout.write(self.style.SUCCESS(f"Super admin {username} is ready"))
