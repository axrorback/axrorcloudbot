from django.urls import path

from internal import views

urlpatterns = [
    path("users/sync", views.SyncUserView.as_view()),
    path("users/batch", views.BatchView.as_view()),
    path("users/search", views.SearchView.as_view()),
    path("users/stats", views.StatsView.as_view()),
    path("users/<uuid:pk>", views.UserView.as_view()),
    path("users/<uuid:pk>/delivery", views.DeliveryView.as_view()),
]
