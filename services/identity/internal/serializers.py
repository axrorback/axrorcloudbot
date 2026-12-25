from rest_framework import serializers

from accounts.models import User
from accounts.roles import permissions_of


class SyncSerializer(serializers.Serializer):
    telegram_id = serializers.IntegerField(min_value=1)
    first_name = serializers.CharField(max_length=128, allow_blank=True, default="")
    last_name = serializers.CharField(max_length=128, allow_blank=True, default="")
    username = serializers.CharField(max_length=64, allow_blank=True, default="")
    language_code = serializers.CharField(max_length=16, allow_blank=True, default="")
    is_premium = serializers.BooleanField(default=False)


class InternalUserSerializer(serializers.ModelSerializer):
    display_name = serializers.CharField(read_only=True)
    language = serializers.CharField(source="profile.language", read_only=True, default="uz")
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "telegram_id",
            "display_name",
            "telegram_username",
            "photo_url",
            "language",
            "role",
            "status",
            "permissions",
            "can_receive_messages",
        ]

    def get_permissions(self, user) -> list[str]:
        return permissions_of(user.role)


class SyncResponseSerializer(serializers.Serializer):
    created = serializers.BooleanField()
    user = InternalUserSerializer()


class DeliverySerializer(serializers.Serializer):
    can_receive_messages = serializers.BooleanField()


class BatchSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.UUIDField(), max_length=200)


class SearchSerializer(serializers.Serializer):
    q = serializers.CharField(max_length=100)


class StatsQuerySerializer(serializers.Serializer):
    days = serializers.IntegerField(min_value=1, max_value=365, default=30)


class DayCountSerializer(serializers.Serializer):
    day = serializers.DateField()
    count = serializers.IntegerField()


class StatsSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    active = serializers.IntegerField(help_text="Active within the requested number of days")
    active_today = serializers.IntegerField()
    new = serializers.IntegerField(help_text="Registered within the requested number of days")
    blocked = serializers.IntegerField()
    registrations = DayCountSerializer(many=True)
