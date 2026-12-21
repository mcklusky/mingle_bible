from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import SimpleRouter

from common.church_news import church_news
from common.come_follow_me import come_follow_me
from common.church_broadcasts import church_broadcasts
from common.health import health

from accounts import views as accounts
from community.groups import GroupViewSet
from community.reels import ReelCommentDetail, ReelCommentLikeView, ReelComments, ReelDetail, ReelLikeView, ReelList
from community.statuses import StatusCommentDetail, StatusCommentLikeView, StatusComments, StatusDetail, StatusList
from community.views import CommentDetail, CommentLikeView, PostViewSet
from events.views import EventReportList, EventViewSet
from faith import family, views as faith
from scriptures import views as scriptures
from growth import belonging
from org.analytics import Analytics
from assist.views import StudyHelper
from community.birthdays import Birthdays, WishBirthday
from events.photos import EventPhotoDetail, EventPhotoLikeView, EventPhotos, PhotoCommentDetail, PhotoCommentLikeView, PhotoComments
from messaging.suggestions import DismissSuggestion, PeopleYouMayKnow
from org import hub
from growth import views as growth
from learning import views as learning
from messaging import calls, group_calls
from messaging import views as messaging
from moderation import views as moderation
from notifications import views as notifications
from org import views as org
from sms_access.views import InboundSMS
from ussd import SharedUSSD

router = SimpleRouter()
router.register("events", EventViewSet, basename="event")
router.register("posts", PostViewSet, basename="post")
router.register("groups", GroupViewSet, basename="group")
router.register("courses", learning.CourseViewSet, basename="course")
router.register("lessons", learning.LessonDetail, basename="lesson")
router.register("class-sessions", learning.SessionDetail, basename="class-session")
router.register("quizzes", learning.QuizDetail, basename="quiz")
router.register("assignments", learning.AssignmentDetail, basename="assignment")

admin.site.site_header = "Mingle Bible admin"
admin.site.site_title = "Mingle Bible admin"
admin.site.index_title = "Connect. Grow. Belong."

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/otp/request/", accounts.OTPRequestView.as_view()),
    path("api/auth/otp/verify/", accounts.OTPVerifyView.as_view()),
    path("api/auth/providers/", accounts.auth_providers),
    path("api/auth/google/", accounts.GoogleSignInView.as_view()),
    path("api/auth/refresh/", accounts.CookieTokenRefreshView.as_view()),
    path("api/auth/logout/", accounts.LogoutView.as_view()),
    path("api/me/", accounts.MeView.as_view()),
    path("api/me/reapply/", accounts.ReapplyView.as_view()),
    path("api/me/ward-change/", accounts.MyWardChangeView.as_view()),
    path("api/me/member-conversion/", accounts.MyMemberConversionView.as_view()),
    path("api/me/photo/", accounts.MePhotoView.as_view()),
    path("api/me/export/", accounts.MeExportView.as_view()),
    path("api/me/phone/", accounts.MePhoneView.as_view()),
    path("api/me/email/", accounts.MeEmailView.as_view()),
    path("api/me/name-change/", accounts.MyNameChangeView.as_view()),
    path("api/name-changes/", accounts.NameChangeQueue.as_view()),
    path("api/name-changes/<uuid:change_id>/", accounts.NameChangeQueue.as_view()),
    path("api/me/qr/", accounts.MeQRView.as_view()),
    path("api/onboarding/", accounts.OnboardingView.as_view()),
    path("api/interests/", accounts.InterestList.as_view()),
    path("api/callings/", accounts.calling_list),
    path("api/approvals/", accounts.ApprovalQueue.as_view()),
    path("api/approvals/<uuid:user_id>/", accounts.ApprovalDecision.as_view()),
    path("api/ward-changes/", accounts.WardChangeQueue.as_view()),
    path("api/ward-changes/<uuid:change_id>/", accounts.WardChangeQueue.as_view()),
    path("api/member-conversions/", accounts.MemberConversionQueue.as_view()),
    path("api/member-conversions/<uuid:conversion_id>/", accounts.MemberConversionQueue.as_view()),
    path("api/org/regions/", org.RegionList.as_view()),
    path("api/org/stakes/", org.StakeList.as_view()),
    path("api/org/wards/", org.WardList.as_view()),
    path("api/org/gathering-places/", org.GatheringPlaceList.as_view()),
    path("api/comments/<uuid:comment_id>/", CommentDetail.as_view()),
    path("api/comments/<uuid:comment_id>/like/", CommentLikeView.as_view()),
    path("api/health/", health),
    path("api/church-news/", church_news),
    path("api/come-follow-me/", come_follow_me),
    path("api/church-broadcasts/", church_broadcasts),
    path("api/statuses/", StatusList.as_view()),
    path("api/reels/", ReelList.as_view()),
    path("api/reels/<uuid:pk>/", ReelDetail.as_view()),
    path("api/reels/<uuid:pk>/like/", ReelLikeView.as_view()),
    path("api/reels/<uuid:pk>/comments/", ReelComments.as_view()),
    path("api/reels/comments/<uuid:pk>/", ReelCommentDetail.as_view()),
    path("api/reels/comments/<uuid:pk>/like/", ReelCommentLikeView.as_view()),
    path("api/statuses/<uuid:pk>/", StatusDetail.as_view()),
    path("api/statuses/<uuid:pk>/comments/", StatusComments.as_view()),
    path("api/statuses/comments/<uuid:pk>/", StatusCommentDetail.as_view()),
    path("api/statuses/comments/<uuid:pk>/like/", StatusCommentLikeView.as_view()),
    path("api/ussd/shared/<str:token>/", SharedUSSD.as_view()),
    path("api/sms/inbound/esms/", InboundSMS.as_view()),
    path("api/feedback/", moderation.FeedbackCreate.as_view()),
    path("api/reports/", moderation.ReportCreate.as_view()),
    path("api/moderation/queue/", moderation.Queue.as_view()),
    path("api/moderation/reports/<uuid:report_id>/dismiss/", moderation.DismissReport.as_view()),
    path("api/moderation/users/<uuid:user_id>/", moderation.UserAction.as_view()),
    path("api/moderation/messages/", messaging.MessageReportQueue.as_view()),
    path("api/moderation/messages/<uuid:pk>/", messaging.MessageReportQueue.as_view()),
    path("api/moderation/<str:target_type>/<uuid:target_id>/", moderation.ContentAction.as_view()),
    path("api/notifications/", notifications.NotificationList.as_view()),
    path("api/notifications/read/", notifications.MarkRead.as_view()),
    path("api/notifications/push/", notifications.PushSubscriptionView.as_view()),
    path("api/reports/events/", EventReportList.as_view()),
    path("api/people/suggestions/", PeopleYouMayKnow.as_view()),
    path("api/people/suggestions/<uuid:user_id>/dismiss/", DismissSuggestion.as_view()),
    path("api/people/<uuid:user_id>/profile/", messaging.PersonProfile.as_view()),
    path("api/people/", messaging.People.as_view()),
    path("api/connections/", messaging.Connections.as_view()),
    path("api/connections/<uuid:pk>/", messaging.ConnectionDetail.as_view()),
    path("api/blocks/", messaging.Blocks.as_view()),
    path("api/blocks/<uuid:user_id>/", messaging.Blocks.as_view()),
    path("api/conversations/", messaging.ConversationList.as_view()),
    path("api/conversations/<uuid:user_id>/", messaging.Thread.as_view()),
    path("api/messages/<uuid:pk>/report/", messaging.ReportMessage.as_view()),
    path("api/messages/<uuid:pk>/reaction/", messaging.ReactToMessage.as_view()),
    path("api/calls/", calls.StartCall.as_view()),
    path("api/groups/<uuid:pk>/call/", group_calls.GroupCallView.as_view()),
    path("api/group-calls/<uuid:pk>/poll/", group_calls.GroupCallPoll.as_view()),
    path("api/group-calls/<uuid:pk>/signal/", group_calls.GroupCallSignal.as_view()),
    path("api/group-calls/<uuid:pk>/leave/", group_calls.LeaveGroupCall.as_view()),
    path("api/group-calls/<uuid:pk>/recording/", group_calls.GroupCallRecording.as_view()),
    path("api/calls/<uuid:pk>/recording/", calls.CallRecording.as_view()),
    path("api/calls/ice/", calls.IceServers.as_view()),
    path("api/calls/incoming/", calls.IncomingCall.as_view()),
    path("api/calls/<uuid:pk>/", calls.CallDetail.as_view()),
    path("api/calls/<uuid:pk>/answer/", calls.AnswerCall.as_view()),
    path("api/calls/<uuid:pk>/end/", calls.EndCall.as_view()),
    path("api/service-hours/", faith.MyHours.as_view()),
    path("api/service-hours/review/", faith.HoursReview.as_view()),
    path("api/service-hours/<uuid:pk>/", faith.HoursReview.as_view()),
    path("api/passport/", faith.Passport.as_view()),
    path("api/events/<uuid:pk>/photos/", EventPhotos.as_view()),
    path("api/events/<uuid:pk>/photos/<uuid:photo_id>/", EventPhotoDetail.as_view()),
    path("api/events/photos/<uuid:photo_id>/comments/", PhotoComments.as_view()),
    path("api/events/photos/<uuid:photo_id>/like/", EventPhotoLikeView.as_view()),
    path("api/events/photos/comments/<uuid:pk>/", PhotoCommentDetail.as_view()),
    path("api/events/photos/comments/<uuid:pk>/like/", PhotoCommentLikeView.as_view()),
    path("api/birthdays/", Birthdays.as_view()),
    path("api/birthdays/<uuid:user_id>/wish/", WishBirthday.as_view()),
    path("api/family/", family.FamilyHistory.as_view()),
    path("api/family/log/<uuid:pk>/", family.FamilyLogEntry.as_view()),
    path("api/family/ancestors/<int:position>/", family.AncestorSlot.as_view()),
    path("api/opportunities/", growth.Opportunities.as_view()),
    path("api/opportunities/<uuid:pk>/", growth.OpportunityDetail.as_view()),
    path("api/businesses/", growth.Businesses.as_view()),
    path("api/businesses/<uuid:pk>/", growth.BusinessDetail.as_view()),
    path("api/mentors/", growth.Mentors.as_view()),
    path("api/mentorships/", growth.Mentorships.as_view()),
    path("api/mentorships/<uuid:pk>/", growth.MentorshipDetail.as_view()),
    path("api/analytics/", Analytics.as_view()),
    path("api/search/", hub.Search.as_view()),
    path("api/badges/", hub.Badges.as_view()),
    path("api/leader/dashboard/", hub.LeaderDashboard.as_view()),
    path("api/study-helper/", StudyHelper.as_view()),
    path("api/scriptures/", scriptures.Library.as_view()),
    path("api/scriptures/search/", scriptures.Search.as_view()),
    path("api/scriptures/download/", scriptures.Download.as_view()),
    path("api/scriptures/<int:book>/<int:chapter>/", scriptures.Chapter.as_view()),
    path("api/pathway/", belonging.MyPathway.as_view()),
    path("api/newcomers/", belonging.Newcomers.as_view()),
    path("api/newcomers/<uuid:pk>/", belonging.Newcomers.as_view()),
    path("api/listings/review/", growth.ListingReview.as_view()),
    path("api/listings/<str:kind>/<uuid:pk>/", growth.ListingReview.as_view()),
    path("api/rota/", learning.MyRota.as_view()),
    path("api/learning/todo/", learning.MyTodo.as_view()),
    path("api/learning/calendar/", learning.LearningCalendar.as_view()),
    path("api/me/certificates/", learning.MyCertificates.as_view()),
    path("api/certificates/<str:code>/", learning.VerifyCertificate.as_view()),
    path("api/", include(router.urls)),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)  # serves uploads only when DEBUG
