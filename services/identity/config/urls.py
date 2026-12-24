from django.urls import include, path

from common import health

urlpatterns = [
    path("healthz", health.live),
    path("readyz", health.ready),
    path("identity/v1/", include("accounts.urls")),
    path("identity/v1/", include("profiles.urls")),
    path("internal/v1/", include("internal.urls")),
]

handler404 = "common.errors.not_found"
handler500 = "common.errors.server_error"
