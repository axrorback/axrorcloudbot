"""Service-to-service API. Not routed by the published nginx servers."""

from datetime import timedelta

from django.db.models import Count, Q
from django.db.models.functions import TruncDate
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers as drf
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Status, User
from accounts.services import upsert_telegram_user
from accounts.telegram import TelegramUser
from accounts.views import search_users
from internal import serializers as s
from internal.authentication import InternalAuthentication, ServiceAllowed


class InternalView(APIView):
    authentication_classes = [InternalAuthentication]
    permission_classes = [ServiceAllowed]
    throttle_classes = []
    allowed_services: tuple[str, ...] = ()

    def validated(self, serializer_class, data):
        serializer = serializer_class(data=data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data


class SyncUserView(InternalView):
    allowed_services = ("bot",)

    @extend_schema(request=s.SyncSerializer, responses=s.SyncResponseSerializer)
    def post(self, request):
        """Register or update a user who wrote to the bot."""
        data = dict(self.validated(s.SyncSerializer, request.data))
        telegram_id = data.pop("telegram_id")
        user, created = upsert_telegram_user(TelegramUser(id=telegram_id, **data), from_bot=True)
        return Response({"created": created, "user": s.InternalUserSerializer(user).data})


class DeliveryView(InternalView):
    allowed_services = ("bot",)

    @extend_schema(request=s.DeliverySerializer, responses={204: None})
    def post(self, request, pk):
        """Record whether Telegram lets the bot message this user."""
        value = self.validated(s.DeliverySerializer, request.data)["can_receive_messages"]
        User.objects.filter(pk=pk).update(can_receive_messages=value)
        return Response(status=204)


class UserView(InternalView):
    allowed_services = ("bot", "platform")

    @extend_schema(responses=s.InternalUserSerializer)
    def get(self, request, pk):
        user = get_object_or_404(User.objects.select_related("profile"), pk=pk)
        return Response(s.InternalUserSerializer(user).data)


class BatchView(InternalView):
    allowed_services = ("platform",)

    @extend_schema(request=s.BatchSerializer, responses=s.InternalUserSerializer(many=True))
    def post(self, request):
        """Up to 200 users by id. Unknown ids are left out."""
        ids = self.validated(s.BatchSerializer, request.data)["ids"]
        users = User.objects.select_related("profile").filter(pk__in=ids)
        return Response(s.InternalUserSerializer(users, many=True).data)


class SearchView(InternalView):
    allowed_services = ("platform",)

    @extend_schema(
        parameters=[s.SearchSerializer],
        responses=inline_serializer("UserIds", {"ids": drf.ListField(child=drf.UUIDField())}),
    )
    def get(self, request):
        """Ids of at most 200 users matching a name, username or Telegram ID."""
        query = self.validated(s.SearchSerializer, request.query_params)["q"]
        ids = search_users(User.objects.order_by("-last_activity"), query).values_list(
            "pk", flat=True
        )
        return Response({"ids": list(ids[:200])})


class StatsView(InternalView):
    allowed_services = ("platform",)

    @extend_schema(parameters=[s.StatsQuerySerializer], responses=s.StatsSerializer)
    def get(self, request):
        """User counts for the dashboard."""
        days = self.validated(s.StatsQuerySerializer, request.query_params)["days"]
        now = timezone.now()
        since = now - timedelta(days=days)
        counts = User.objects.aggregate(
            total=Count("pk"),
            active=Count("pk", filter=Q(last_activity__gte=since)),
            active_today=Count("pk", filter=Q(last_activity__gte=now - timedelta(days=1))),
            new=Count("pk", filter=Q(date_joined__gte=since)),
            blocked=Count("pk", filter=Q(status=Status.BLOCKED)),
        )
        registrations = (
            User.objects.filter(date_joined__gte=since)
            .annotate(day=TruncDate("date_joined"))
            .values("day")
            .annotate(count=Count("pk"))
            .order_by("day")
        )
        return Response({**counts, "registrations": list(registrations)})
