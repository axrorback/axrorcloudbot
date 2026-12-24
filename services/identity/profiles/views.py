from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.serializers import MeSerializer
from profiles.models import Profile
from profiles.serializers import (
    PreferencesResponseSerializer,
    ProfileUpdateSerializer,
    ReadingPreferencesSerializer,
)


class MeView(APIView):
    @extend_schema(responses=MeSerializer)
    def get(self, request):
        """The signed-in user."""
        return self._reply(request)

    @extend_schema(request=ProfileUpdateSerializer, responses=MeSerializer)
    def patch(self, request):
        """Change the interface language."""
        serializer = ProfileUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        Profile.objects.update_or_create(user=request.user, defaults=serializer.validated_data)
        request.user.refresh_from_db()
        return self._reply(request)

    def _reply(self, request):
        context = {"client": request.auth["client"]}
        return Response(MeSerializer(request.user, context=context).data)


class PreferencesView(APIView):
    @extend_schema(responses=PreferencesResponseSerializer)
    def get(self, request):
        """Reading preferences, or null when the user never changed them."""
        return self._reply(Profile.objects.filter(user=request.user).first())

    @extend_schema(request=ReadingPreferencesSerializer, responses=PreferencesResponseSerializer)
    def put(self, request):
        """Replace the reading preferences."""
        serializer = ReadingPreferencesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile, _ = Profile.objects.update_or_create(
            user=request.user,
            defaults={
                "reading_preferences": serializer.validated_data,
                "preferences_updated_at": timezone.now(),
            },
        )
        return self._reply(profile)

    def _reply(self, profile):
        return Response(
            {
                "preferences": (profile and profile.reading_preferences) or None,
                "updated_at": profile and profile.preferences_updated_at,
            }
        )
