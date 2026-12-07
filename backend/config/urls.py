from django.contrib import admin
from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from accounts.views import MeView, OTPRequestView, OTPVerifyView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/otp/request/", OTPRequestView.as_view()),
    path("api/auth/otp/verify/", OTPVerifyView.as_view()),
    path("api/auth/refresh/", TokenRefreshView.as_view()),
    path("api/me/", MeView.as_view()),
]
