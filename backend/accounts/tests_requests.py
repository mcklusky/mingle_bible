"""Reapplication, ward transfer, friend-to-member and cookie refresh (work added alongside R2-R4)."""
from django.test import override_settings
from rest_framework.test import APIClient

from accounts.models import MemberApproval, MemberConversion, User, WardChange
from events.tests import EventFixture


class ReapplyTests(EventFixture):
    def test_rejected_member_reapplies_and_returns_to_queue(self):
        pending = User.objects.create_user("+233240000031", membership_type="member", ward=self.a1, home_gathering_place=self.gp, status=User.Status.PENDING)
        rep = self.client_for(self.rep_a1)
        ids = lambda: {str(u["id"]) for u in rep.get("/api/approvals/").json()}  # noqa: E731
        self.assertIn(str(pending.id), ids())  # never decided: must be listed (regression: NULL excluded)
        rep.post(f"/api/approvals/{pending.id}/", {"decision": "rejected", "reason": "Wrong ward"}, format="json")
        self.assertNotIn(str(pending.id), ids())
        c = self.client_for(pending)
        self.assertEqual(c.post("/api/me/reapply/").status_code, 202)
        self.assertEqual(c.post("/api/me/reapply/").status_code, 409)
        self.assertIn(str(pending.id), ids())
        self.assertEqual(rep.post(f"/api/approvals/{pending.id}/", {"decision": "approved"}, format="json").status_code, 200)
        self.assertEqual(MemberApproval.objects.filter(user=pending).count(), 3)


class WardChangeTests(EventFixture):
    def test_member_moves_ward_after_approval(self):
        c = self.client_for(self.m_a1)
        body = {"ward": str(self.a2.id), "gathering_place": str(self.gp.id)}
        self.assertEqual(c.post("/api/me/ward-change/", {"ward": str(self.a1.id), "gathering_place": str(self.gp.id)}, format="json").status_code, 400)
        self.assertEqual(c.post("/api/me/ward-change/", {"ward": str(self.b1.id), "gathering_place": str(self.gp.id)}, format="json").status_code, 400)  # gp doesn't serve b1
        self.assertEqual(c.post("/api/me/ward-change/", body, format="json").status_code, 201)
        self.assertEqual(c.post("/api/me/ward-change/", body, format="json").status_code, 409)
        self.assertEqual(self.client_for(self.friend).post("/api/me/ward-change/", body, format="json").status_code, 403)

        change = WardChange.objects.get()
        self.assertEqual(self.client_for(self.rep_a1).post(f"/api/ward-changes/{change.id}/", {"decision": "approved"}, format="json").status_code, 404)  # a2 is not theirs
        r = self.client_for(self.stake_leader).post(f"/api/ward-changes/{change.id}/", {"decision": "approved"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.m_a1.refresh_from_db()
        self.assertEqual(self.m_a1.ward_id, self.a2.id)


class MemberConversionTests(EventFixture):
    def test_friend_becomes_member_after_approval(self):
        c = self.client_for(self.friend)
        body = {"ward": str(self.a1.id), "gathering_place": str(self.gp.id)}
        self.assertEqual(self.client_for(self.m_a1).post("/api/me/member-conversion/", body, format="json").status_code, 403)
        self.assertEqual(c.post("/api/me/member-conversion/", body, format="json").status_code, 201)
        conv = MemberConversion.objects.get()
        queue = self.client_for(self.rep_a1).get("/api/member-conversions/").json()
        self.assertEqual([str(q["id"]) for q in queue], [str(conv.id)])
        r = self.client_for(self.rep_a1).post(f"/api/member-conversions/{conv.id}/", {"decision": "approved"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.friend.refresh_from_db()
        self.assertEqual((self.friend.membership_type, self.friend.ward_id), ("member", self.a1.id))


@override_settings(FRONTEND_URL="http://localhost:3000")
class CookieRefreshTests(EventFixture):
    def setUp(self):
        super().setUp()
        from django.core.cache import cache
        cache.clear()  # login endpoints are rate-limited per IP; other tests share the counter

    def test_refresh_token_lives_in_httponly_cookie(self):
        from datetime import timedelta

        from django.utils import timezone

        from accounts import otp
        from accounts.models import OTPCode
        c = APIClient()
        code = "123456"
        OTPCode.objects.create(phone=self.m_a1.phone, code_hash=otp._hash(self.m_a1.phone, code), expires_at=timezone.now() + timedelta(minutes=5))
        r = c.post("/api/auth/otp/verify/", {"phone": self.m_a1.phone, "code": code}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertNotIn("refresh", r.json())
        cookie = r.cookies["mb_refresh"]
        self.assertTrue(cookie["httponly"])
        self.assertIn("access", c.post("/api/auth/refresh/", {}, format="json").json())
        self.assertEqual(c.post("/api/auth/refresh/", {}, format="json", HTTP_ORIGIN="https://evil.example").status_code, 403)
        self.assertEqual(c.post("/api/auth/logout/").status_code, 204)
        self.assertEqual(c.post("/api/auth/refresh/", {}, format="json").status_code, 401)
