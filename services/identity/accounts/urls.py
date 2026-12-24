from django.urls import path

from accounts import views

urlpatterns = [
    path("auth/telegram/miniapp", views.MiniAppLoginView.as_view()),
    path("auth/telegram/widget", views.WidgetLoginView.as_view()),
    path("auth/admin/login", views.AdminLoginView.as_view()),
    path("auth/refresh", views.RefreshView.as_view()),
    path("auth/logout", views.LogoutView.as_view()),
    path("me/password", views.MyPasswordView.as_view()),
    path("me/sessions", views.MySessionsView.as_view()),
    path("me/sessions/<uuid:session_id>", views.MySessionView.as_view()),
    path("admin/users", views.AdminUserListView.as_view()),
    path("admin/users/<uuid:pk>", views.AdminUserView.as_view()),
    path("admin/users/<uuid:pk>/block", views.BlockView.as_view()),
    path("admin/users/<uuid:pk>/unblock", views.UnblockView.as_view()),
    path("admin/users/<uuid:pk>/role", views.RoleView.as_view()),
    path("admin/users/<uuid:pk>/credentials", views.CredentialsView.as_view()),
    path("admin/staff", views.StaffView.as_view()),
    path("admin/roles", views.RolesView.as_view()),
]
