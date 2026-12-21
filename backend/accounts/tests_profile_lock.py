"""Hard-to-change profile details (decision 063): email needs two codes, real names need a leader, DOB stays put."""
import re
from datetime import date, timedelta

from django.core import mail
from django.test import override_settings
from django.utils import timezone

from accounts.models import MemberApproval, NameChange, User
from events.tests import EventFixture
from moderation.models import AuditLog
from notifications.models import Notification

NEW = "new@example.com"


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class EmailChangeTests(EventFixture):
    def setUp(self):
        super().setUp()
        self.m_a1.email = "old@example.com"
        self.m_a1.save()
        self.c = self.client_for(self.m_a1)

    def codes(self):
        return {m.to[0]: re.search(r"\d{6}", m.body).group() for m in mail.outbox}

    def test_patch_cannot_change_email(self):
        self.c.patch("/api/me/", {"email": "evil@example.com"}, format="json")
        self.m_a1.refresh_from_db()
        self.assertEqual(self.m_a1.email, "old@example.com")

    def test_needs_both_codes(self):
        r = self.c.post("/api/me/email/", {"email": NEW}, format="json")
        self.assertEqual((r.status_code, r.json()["sent_to"], r.json()["old_sent_to"]), (202, "n***@example.com", "o***@example.com"))
        codes = self.codes()
        self.assertIn("change your Mingle Bible email", mail.outbox[-1].body)
        self.assertIn("confirmation code", mail.outbox[-1].alternatives[0][0])
        # new-address code alone is not enough
        self.assertEqual(self.c.post("/api/me/email/", {"email": NEW, "code": codes[NEW]}, format="json").status_code, 400)
        self.c.post("/api/me/email/", {"email": NEW}, format="json")
        codes = self.codes()
        # swapping the codes fails
        self.assertEqual(self.c.post("/api/me/email/", {"email": NEW, "code": codes["old@example.com"], "old_code": codes[NEW]}, format="json").status_code, 400)
        self.c.post("/api/me/email/", {"email": NEW}, format="json")
        codes = self.codes()
        r = self.c.post("/api/me/email/", {"email": NEW, "code": codes[NEW], "old_code": codes["old@example.com"]}, format="json")
        self.assertEqual((r.status_code, r.json()["email"]), (200, NEW))
        self.assertTrue(AuditLog.objects.filter(action="email_changed").exists())

    def test_code_bound_to_requested_address(self):
        self.c.post("/api/me/email/", {"email": NEW}, format="json")
        codes = self.codes()
        r = self.c.post("/api/me/email/", {"email": "other@example.com", "code": codes[NEW], "old_code": codes["old@example.com"]}, format="json")
        self.assertEqual(r.status_code, 400)
        self.m_a1.refresh_from_db()
        self.assertEqual(self.m_a1.email, "old@example.com")

    def test_first_email_needs_only_new_code(self):
        self.m_a1.email = None
        self.m_a1.save()
        r = self.c.post("/api/me/email/", {"email": NEW}, format="json")
        self.assertIsNone(r.json()["old_sent_to"])
        r = self.c.post("/api/me/email/", {"email": NEW, "code": self.codes()[NEW]}, format="json")
        self.assertEqual(r.status_code, 200)

    def test_refused(self):
        self.m_a2.email = "taken@example.com"
        self.m_a2.save()
        self.assertEqual(self.c.post("/api/me/email/", {"email": "TAKEN@example.com"}, format="json").status_code, 400)
        self.assertEqual(self.c.post("/api/me/email/", {"email": "Old@example.com"}, format="json").status_code, 400)
        self.assertEqual(self.c.post("/api/me/email/", {"email": "nope"}, format="json").status_code, 400)
        self.assertEqual(mail.outbox, [])


class NameLockTests(EventFixture):
    def test_pending_member_edits_freely_approved_cannot(self):
        pending = User.objects.create_user("+233240000041", membership_type="member", ward=self.a1, home_gathering_place=self.gp, status=User.Status.PENDING)
        self.assertEqual(self.client_for(pending).patch("/api/me/", {"first_name": "Ama"}, format="json").status_code, 200)
        c = self.client_for(self.m_a1)
        self.assertEqual(c.patch("/api/me/", {"first_name": "Someone"}, format="json").status_code, 400)
        # sending the unchanged name (the profile form does) is fine
        self.assertEqual(c.patch("/api/me/", {"first_name": self.m_a1.first_name, "bio": "hi"}, format="json").status_code, 200)

    def test_request_approve_and_cooldown(self):
        c = self.client_for(self.m_a1)
        body = {"first_name": "Abena", "last_name": "Mensah", "note": "Married"}
        self.assertEqual(c.post("/api/me/name-change/", body, format="json").status_code, 201)
        self.assertEqual(c.post("/api/me/name-change/", body, format="json").status_code, 409)  # one pending
        change = NameChange.objects.get()
        self.assertEqual(self.client_for(self.m_b1).get("/api/name-changes/").status_code, 200)
        self.assertEqual(self.client_for(self.m_b1).get("/api/name-changes/").json(), [])  # not a leader
        rep_queue = self.client_for(self.rep_a1).get("/api/name-changes/").json()
        self.assertEqual([q["id"] for q in rep_queue], [str(change.id)])
        r = self.client_for(self.rep_a1).post(f"/api/name-changes/{change.id}/", {"decision": "approved"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.m_a1.refresh_from_db()
        self.assertEqual((self.m_a1.first_name, self.m_a1.last_name), ("Abena", "Mensah"))
        # 60-day limit after an approved change
        r = c.post("/api/me/name-change/", {"first_name": "Efua", "last_name": "Mensah"}, format="json")
        self.assertEqual(r.status_code, 409)
        self.assertIn("another name change", r.json()["detail"])
        NameChange.objects.filter(pk=change.pk).update(decided_at=timezone.now() - timedelta(days=61))
        self.assertEqual(c.post("/api/me/name-change/", {"first_name": "Efua", "last_name": "Mensah"}, format="json").status_code, 201)

    def test_out_of_scope_leader_and_rejection(self):
        c = self.client_for(self.m_b1)
        c.post("/api/me/name-change/", {"first_name": "X", "last_name": "Y"}, format="json")
        change = NameChange.objects.get()
        self.assertEqual(self.client_for(self.rep_a1).post(f"/api/name-changes/{change.id}/", {"decision": "approved"}, format="json").status_code, 404)
        r = self.client_for(self.national).post(f"/api/name-changes/{change.id}/", {"decision": "rejected", "reason": "Speak to me"}, format="json")
        self.assertEqual(r.status_code, 200)
        # a rejection doesn't use up the allowance
        self.assertEqual(c.post("/api/me/name-change/", {"first_name": "X", "last_name": "Z"}, format="json").status_code, 201)

    def test_leader_request_goes_to_another_leader_not_themselves(self):
        self.rep_a1.first_name = "Kofi"
        self.rep_a1.save()
        self.client_for(self.rep_a1).post("/api/me/name-change/", {"first_name": "Kwame", "last_name": "Boateng"}, format="json")
        change = NameChange.objects.get()
        self.assertEqual(self.client_for(self.rep_a1).get("/api/name-changes/").json(), [])
        self.assertEqual(self.client_for(self.rep_a1).post(f"/api/name-changes/{change.id}/", {"decision": "approved"}, format="json").status_code, 404)
        self.assertEqual([q["id"] for q in self.client_for(self.national).get("/api/name-changes/").json()], [str(change.id)])

    def test_dob_cannot_be_changed_by_member(self):
        self.m_a1.date_of_birth = date(2000, 1, 1)
        self.m_a1.save()
        self.client_for(self.m_a1).patch("/api/me/", {"date_of_birth": "1990-01-01"}, format="json")
        self.m_a1.refresh_from_db()
        self.assertEqual(self.m_a1.date_of_birth, date(2000, 1, 1))


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class EmailActivationTests(EventFixture):
    """Members are activated by confirming their email, not by a leader."""

    def setUp(self):
        super().setUp()
        self.m_a1.status, self.m_a1.email = User.Status.PENDING, None
        self.m_a1.save()
        self.c = self.client_for(self.m_a1)

    def confirm(self, email="ama@example.com"):
        self.c.post("/api/me/email/", {"email": email}, format="json")
        code = re.search(r"\d{6}", mail.outbox[-1].body).group()
        return self.c.post("/api/me/email/", {"email": email, "code": code}, format="json")

    def test_confirming_email_activates_member(self):
        r = self.confirm()
        self.assertEqual((r.status_code, r.json()["status"]), (200, "active"))
        self.assertTrue(self.m_a1.approvals.filter(decision="approved", reviewer=None).exists())
        self.assertTrue(Notification.objects.filter(user=self.m_a1, type="member_approved").exists())

    def test_rejected_member_still_needs_a_leader(self):
        MemberApproval.objects.create(user=self.m_a1, decision="rejected", reason="Not known in the ward")
        self.assertEqual(self.confirm().json()["status"], "pending")

    def test_friends_and_active_members_unchanged(self):
        self.m_a1.membership_type = User.Membership.FRIEND
        self.m_a1.status, self.m_a1.ward = User.Status.LIMITED, None
        self.m_a1.save()
        self.assertEqual(self.confirm().json()["status"], "limited")
