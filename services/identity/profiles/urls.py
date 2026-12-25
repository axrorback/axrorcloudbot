from django.urls import path

from profiles import views

urlpatterns = [
    path("me", views.MeView.as_view()),
    path("me/preferences", views.PreferencesView.as_view()),
]
