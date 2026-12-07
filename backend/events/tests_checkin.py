import threading
import unittest
from datetime import timedelta

from django.db import connection
from django.test import TransactionTestCase
from django.utils import timezone

from accounts import qr
from accounts.models import RoleAssignment, User
from moderation.models import AuditLog
from org.models import Country, GatheringPlace, Region, Stake, Ward

from . import rules
from .models import CheckIn, Event, Registration
from .tests import EventFixture

Role, Scope = RoleAssignment.Role, RoleAssignment.Scope
A = Event.Audience


class QRCredentialTests(EventFixture):
    def test_get_is_stable_and_opaque(self):
        c = self.client_for(self.m_a1)
        first = c.get("/api/me/qr/").json()["payload"]
        self.assertTrue(first.startswith("mb1."))
        self.assertEqual(c.get("/api/me/qr/").json()["payload"], first)
        for private in (str(self.m_a1.id), self.m_a1.id.hex, self.m_a1.phone, "240000011"):
            self.assertNotIn(private, first)
        self.assertNotEqual(self.client_for(self.m_a2).get("/api/me/qr/").json()["payload"], first)

    def test_regenerate_invalidates_old_code(self):
        c = self.client_for(self.m_a1)
        old = c.get("/api/me/qr/").json()["payload"]
        r = c.post("/api/me/qr/")
        self.assertEqual(r.status_code, 201)
        new = r.json()["payload"]
        self.assertNotEqual(new, old)
        self.assertEqual(c.get("/api/me/qr/").json()["payload"], new)
        log = AuditLog.objects.get(action="qr_regenerated")
        self.assertEqual(log.object_id, self.m_a1.id)
        self.assertNotIn(new.split(".", 1)[1], str(log.data))
        # the old code no longer checks anyone in
        e = self.event(starts_at=self.now + timedelta(hours=1), ends_at=self.now + timedelta(hours=3))
        Registration.objects.create(event=e, user=self.m_a1, status="confirmed")
        scan = lambda p: self.client_for(self.gp_admin).post(f"/api/events/{e.id}/check-in/", {"payload": p}, format="json")  # noqa: E731
        self.assertEqual(scan(old).json()["result"], "invalid_qr")
        self.assertEqual(scan(new).json()["result"], "checked_in")

    def test_access_rules(self):
        self.assertEqual(self.client_for(User.objects.create_user("+233240000098")).get("/api/me/qr/").status_code, 403)
        for status_ in (User.Status.PENDING, User.Status.SUSPENDED):
            u = self.member(f"+23324000009{len(status_)}", self.a1, status_)
            self.assertEqual(self.client_for(u).get("/api/me/qr/").status_code, 403, status_)
            self.assertEqual(self.client_for(u).post("/api/me/qr/").status_code, 403, status_)
        self.assertEqual(self.client_for(self.friend).get("/api/me/qr/").status_code, 200)
        from rest_framework.test import APIClient

        self.assertEqual(APIClient().get("/api/me/qr/").status_code, 401)


class CheckInTests(EventFixture):
    def setUp(self):
        super().setUp()
        self.e = self.event(A.WARD, self.a1.id, starts_at=self.now + timedelta(hours=1), ends_at=self.now + timedelta(hours=3))
        self.reg = Registration.objects.create(event=self.e, user=self.m_a1, status="confirmed")
        self.rep = self.client_for(self.rep_a1)

    def scan(self, user, client=None, event=None):
        payload = user if isinstance(user, str) else qr.payload(user)
        return (client or self.rep).post(f"/api/events/{(event or self.e).id}/check-in/", {"payload": payload}, format="json")

    def test_confirmed_member_checks_in_once(self):
        r = self.scan(self.m_a1)
        self.assertEqual(r.status_code, 201, r.content)
        body = r.json()
        self.assertEqual((body["result"], body["method"], body["member"]["id"]), ("checked_in", "qr", str(self.m_a1.id)))
        self.assertNotIn("phone", body["member"])
        again = self.scan(self.m_a1)
        self.assertEqual((again.status_code, again.json()["result"]), (200, "already_checked_in"))
        ci = CheckIn.objects.get()
        self.assertEqual((ci.event, ci.user, ci.checked_in_by, ci.registration), (self.e, self.m_a1, self.rep_a1, self.reg))
        self.assertEqual(AuditLog.objects.filter(action="check_in_qr", object_id=ci.id).count(), 1)

    def test_unconfirmed_registrations_refused(self):
        for i, st in enumerate(["pending", "rejected", "waitlist", "cancelled"]):
            u = self.member(f"+23324100000{i}", self.a1)
            Registration.objects.create(event=self.e, user=u, status=st)
            r = self.scan(u)
            self.assertEqual(r.status_code, 409, st)
            self.assertEqual((r.json()["result"], r.json()["registration_status"]), ("registration_not_confirmed", st))
        self.assertFalse(CheckIn.objects.exists())

    def test_member_state_and_bad_codes(self):
        self.m_a1.status = User.Status.SUSPENDED
        self.m_a1.save()
        self.assertEqual(self.scan(self.m_a1).json()["result"], "member_not_eligible")
        self.assertEqual(self.scan(self.m_a2).json()["result"], "not_registered")
        for junk in ("hello", "mb1.short", "mb1." + "x" * 32, ""):
            r = self.scan(junk)
            self.assertEqual(r.status_code, 400, junk)
        self.assertFalse(CheckIn.objects.exists())

    def test_event_must_be_open(self):
        later = self.event(A.WARD, self.a1.id, starts_at=self.now + timedelta(days=2), ends_at=self.now + timedelta(days=2, hours=2))
        Registration.objects.create(event=later, user=self.m_a1, status="confirmed")
        self.assertEqual(self.scan(self.m_a1, event=later).json()["result"], "event_not_open")
        self.e.status = Event.Status.CANCELLED
        self.e.save()
        self.assertEqual(self.scan(self.m_a1).json()["result"], "event_not_open")

    def test_window_edges(self):
        e = self.e
        rules_now = lambda t: rules.check_in(e.pk, self.rep_a1, t, CheckIn.Method.QR, token=self.m_a1.qr_token)  # noqa: E731
        qr.payload(self.m_a1)
        self.m_a1.refresh_from_db()
        with self.assertRaises(rules.CheckInError):
            rules_now(e.starts_at - timedelta(hours=2, seconds=1))
        with self.assertRaises(rules.CheckInError):
            rules_now(e.ends_at + timedelta(hours=2, seconds=1))
        self.assertTrue(rules_now(e.starts_at - timedelta(hours=2))[1])

    def test_only_managers_of_this_event(self):
        rep_a2 = self.leader("+233200000009", Role.WARD_REP, Scope.WARD, self.a2.id)
        b_leader = self.leader("+233200000010", Role.STAKE_LEADER, Scope.STAKE, self.stake_b.id)
        for u in (rep_a2, b_leader):
            u.membership_type = "member"
            u.save()
        for outsider in (rep_a2, b_leader, self.m_a2, self.m_a1):
            c = self.client_for(outsider)
            self.assertEqual(self.scan(self.m_a1, client=c).status_code, 404)
            self.assertEqual(c.post(f"/api/events/{self.e.id}/check-in/manual/", {"registration_id": str(self.reg.id)}, format="json").status_code, 404)
            self.assertEqual(c.get(f"/api/events/{self.e.id}/check-in/search/?q=ab").status_code, 404)
        for manager in (self.stake_leader, self.national):
            CheckIn.objects.all().delete()
            self.assertEqual(self.scan(self.m_a1, client=self.client_for(manager)).status_code, 201)
        self.assertEqual(len(CheckIn.objects.all()), 1)


class ManualCheckInTests(CheckInTests):
    """Same rules as QR, by registration id."""

    def manual(self, reg, client=None):
        return (client or self.rep).post(f"/api/events/{self.e.id}/check-in/manual/", {"registration_id": str(reg.id)}, format="json")

    def test_search_then_manual_check_in(self):
        self.m_a1.display_name = "Ama Mensah"
        self.m_a1.save()
        found = self.rep.get(f"/api/events/{self.e.id}/check-in/search/?q=mens").json()
        self.assertEqual([(f["registration_id"], f["checked_in_at"]) for f in found], [(str(self.reg.id), None)])
        self.assertEqual(self.rep.get(f"/api/events/{self.e.id}/check-in/search/?q=a").status_code, 400)
        r = self.manual(self.reg)
        self.assertEqual((r.status_code, r.json()["method"]), (201, "manual"))
        self.assertEqual(self.manual(self.reg).json()["result"], "already_checked_in")
        self.assertEqual(self.scan(self.m_a1).json()["result"], "already_checked_in")
        self.assertIsNotNone(self.rep.get(f"/api/events/{self.e.id}/check-in/search/?q=mens").json()[0]["checked_in_at"])
        self.assertEqual(AuditLog.objects.filter(action="check_in_manual").count(), 1)

    def test_manual_same_status_rules(self):
        self.reg.status = "waitlist"
        self.reg.save()
        self.assertEqual(self.manual(self.reg).json()["result"], "registration_not_confirmed")
        other = self.event(A.WARD, self.a1.id, starts_at=self.now + timedelta(hours=1), ends_at=self.now + timedelta(hours=2))
        other_reg = Registration.objects.create(event=other, user=self.m_a2, status="confirmed")
        self.assertEqual(self.manual(other_reg).json()["result"], "not_registered")  # registration of another event
        self.assertEqual(self.rep.post(f"/api/events/{self.e.id}/check-in/manual/", {"registration_id": "nope"}, format="json").status_code, 400)


@unittest.skipUnless(connection.vendor == "postgresql", "needs real row locks; SQLite serializes all writes")
class ConcurrentScanTests(TransactionTestCase):
    def test_simultaneous_scans_create_one_check_in(self):
        gh = Country.objects.create(name="Ghana", code="GH")
        ward = Ward.objects.create(stake=Stake.objects.create(region=Region.objects.create(country=gh, name="R"), name="S"), name="W")
        gp = GatheringPlace.objects.create(name="GP")
        leader = User.objects.create_user("+233200000001", status="active")
        member = User.objects.create_user("+233240000001", status="active", membership_type="member", ward=ward)
        now = timezone.now()
        e = Event.objects.create(
            title="E", gathering_place=gp, audience_scope=A.WARD, audience_scope_id=ward.id, status="published",
            starts_at=now, ends_at=now + timedelta(hours=1), created_by=leader,
        )
        Registration.objects.create(event=e, user=member, status="confirmed")
        token = qr.payload(member)[len(qr.PREFIX):]

        n = 8
        barrier, results, errors = threading.Barrier(n), [], []

        def scan():
            try:
                barrier.wait()
                results.append(rules.check_in(e.pk, leader, timezone.now(), CheckIn.Method.QR, token=token)[1])
            except Exception as exc:  # surface thread errors in the main thread
                errors.append(exc)
            finally:
                connection.close()

        threads = [threading.Thread(target=scan) for _ in range(n)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(errors, [])
        self.assertEqual(sorted(results), [False] * (n - 1) + [True])
        self.assertEqual(CheckIn.objects.count(), 1)
