from rest_framework.test import APIClient

from events.tests import EventFixture
from moderation.models import Feedback


class FeedbackTests(EventFixture):
    def test_any_signed_in_user_can_send(self):
        r = self.client_for(self.m_a1).post("/api/feedback/", {"message": "  Scanner was slow  ", "page": "/events"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        f = Feedback.objects.get()
        self.assertEqual((f.user, f.message, f.page), (self.m_a1, "Scanner was slow", "/events"))

    def test_blank_and_anonymous_rejected(self):
        self.assertEqual(self.client_for(self.m_a1).post("/api/feedback/", {"message": "   "}, format="json").status_code, 400)
        self.assertEqual(APIClient().post("/api/feedback/", {"message": "hi"}, format="json").status_code, 401)
        self.assertFalse(Feedback.objects.exists())


class HealthTests(EventFixture):
    def test_health_is_public(self):
        r = APIClient().get("/api/health/")
        self.assertEqual((r.status_code, r.json()), (200, {"ok": True}))
