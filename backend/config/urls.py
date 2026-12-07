from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import SimpleRouter
from rest_framework_simplejwt.views import TokenRefreshView

from accounts import views as accounts
from events.views import EventViewSet
from org import views as org

router = SimpleRouter()
router.register("events", EventViewSet, basename="event")

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/otp/request/", accounts.OTPRequestView.as_view()),
    path("api/auth/otp/verify/", accounts.OTPVerifyView.as_view()),
    path("api/auth/refresh/", TokenRefreshView.as_view()),
    path("api/me/", accounts.MeView.as_view()),
    path("api/me/photo/", accounts.MePhotoView.as_view()),
    path("api/me/qr/", accounts.MeQRView.as_view()),
    path("api/onboarding/", accounts.OnboardingView.as_view()),
    path("api/interests/", accounts.InterestList.as_view()),
    path("api/approvals/", accounts.ApprovalQueue.as_view()),
    path("api/approvals/<uuid:user_id>/", accounts.ApprovalDecision.as_view()),
    path("api/org/regions/", org.RegionList.as_view()),
    path("api/org/stakes/", org.StakeList.as_view()),
    path("api/org/wards/", org.WardList.as_view()),
    path("api/org/gathering-places/", org.GatheringPlaceList.as_view()),
    path("api/", include(router.urls)),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)  # serves uploads only when DEBUG
