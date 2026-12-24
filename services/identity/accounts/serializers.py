from django.core.validators import RegexValidator
from rest_framework import serializers

from accounts.models import Client, Role, Session, Status, User
from accounts.roles import permissions_of

username_validator = RegexValidator(
    r"^[A-Za-z0-9_.-]{3,64}$", "Use 3 to 64 letters, digits, dots, dashes or underscores."
)


class MiniAppLoginSerializer(serializers.Serializer):
    init_data = serializers.CharField(max_length=8192, trim_whitespace=False)


class WidgetLoginSerializer(serializers.Serializer):
    id = serializers.IntegerField(min_value=1)
    first_name = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False)
    last_name = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False)
    username = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False)
    photo_url = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False)
    auth_date = serializers.IntegerField(min_value=1)
    hash = serializers.CharField(max_length=64)


class AdminLoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=64)
    password = serializers.CharField(max_length=256, trim_whitespace=False, write_only=True)


class ClientSerializer(serializers.Serializer):
    client = serializers.ChoiceField(choices=Client.choices)


class MeSerializer(serializers.ModelSerializer):
    display_name = serializers.CharField(read_only=True)
    language = serializers.CharField(source="profile.language", read_only=True)
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "display_name",
            "first_name",
            "last_name",
            "username",
            "telegram_username",
            "photo_url",
            "role",
            "language",
            "permissions",
            "date_joined",
        ]
        read_only_fields = fields

    def get_permissions(self, user) -> list[str]:
        return permissions_of(user.role) if self.context.get("client") == Client.ADMIN else []


class TokenResponseSerializer(serializers.Serializer):
    access_token = serializers.CharField()
    expires_in = serializers.IntegerField()
    user = MeSerializer()


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(max_length=256, trim_whitespace=False)
    new_password = serializers.CharField(max_length=256, trim_whitespace=False)


class SessionSerializer(serializers.ModelSerializer):
    current = serializers.SerializerMethodField()

    class Meta:
        model = Session
        fields = [
            "id",
            "client",
            "created_at",
            "rotated_at",
            "expires_at",
            "ip",
            "user_agent",
            "current",
        ]

    def get_current(self, session) -> bool:
        return str(session.pk) == self.context["session_id"]


class AdminUserSerializer(serializers.ModelSerializer):
    display_name = serializers.CharField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "display_name",
            "first_name",
            "last_name",
            "username",
            "telegram_id",
            "telegram_username",
            "telegram_language",
            "is_premium",
            "photo_url",
            "role",
            "status",
            "blocked_reason",
            "can_receive_messages",
            "date_joined",
            "last_activity",
            "last_login",
        ]
        read_only_fields = fields


class StaffSerializer(serializers.ModelSerializer):
    display_name = serializers.CharField(read_only=True)
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "display_name", "role", "permissions"]

    def get_permissions(self, user) -> list[str]:
        return permissions_of(user.role)


class UserFilterSerializer(serializers.Serializer):
    q = serializers.CharField(required=False, allow_blank=True, max_length=100)
    role = serializers.ChoiceField(choices=Role.choices, required=False)
    status = serializers.ChoiceField(choices=Status.choices, required=False)
    ordering = serializers.ChoiceField(
        choices=["-date_joined", "date_joined", "-last_activity", "last_activity"],
        default="-date_joined",
    )


class BlockSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class RoleSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=Role.choices)


class CredentialsSerializer(serializers.Serializer):
    username = serializers.CharField(validators=[username_validator])
    password = serializers.CharField(max_length=256, trim_whitespace=False, write_only=True)


class CreateStaffSerializer(CredentialsSerializer):
    first_name = serializers.CharField(max_length=128)
    last_name = serializers.CharField(max_length=128, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=[c for c in Role.choices if c[0] != Role.USER])


class RoleInfoSerializer(serializers.Serializer):
    role = serializers.CharField()
    label = serializers.CharField()
    permissions = serializers.ListField(child=serializers.CharField())
