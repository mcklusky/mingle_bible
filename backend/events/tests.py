from datetime import timedelta

from django.utils import timezone

from accounts.models import RoleAssignment, User
from accounts.tests_onboarding import OrgFixture
from moderation.models import AuditLog

from .models import Event, Registration

Role, Scope = RoleAssignment.Role, RoleAssignment.Scope
A = Event.Audience


class EventFixture(OrgFixture):
    def setUp(self):
        self.now = timezone.now()
        self.rep_a1 = self.leader("+233200000001", Role.WARD_REP, Scope.WARD, self.a1.id)
        self.stake_leader = self.leader("+233200000002", Role.STAKE_LEADER, Scope.STAKE, self.stake_a.id)
        self.gp_admin = self.leader("+233200000003", Role.GP_ADMIN, Scope.GATHERING_PLACE, self.gp.id)
        self.national = self.leader("+233200000004", Role.NATIONAL_ADMIN, Scope.COUNTRY, self.gh.id)
        for u in (self.rep_a1, self.stake_leader, self.gp_admin, self.national):
            u.membership_type, u.ward = "member", self.a1
            u.save()
        self.m_a1 = self.member("+233240000011", self.a1)
        self.m_a2 = self.member("+233240000012", self.a2)
        self.m_b1 = self.member("+233240000013", self.b1)
        self.friend = User.objects.create_user(
            "+233240000020", membership_type="friend", home_gathering_place=self.gp, status=User.Status.LIMITED
        )

    def member(self, phone, ward, status=User.Status.ACTIVE):
        return User.objects.create_user(
            phone, membership_type="member", ward=ward, home_gathering_place=self.gp, status=status
        )

    def event(self, audience=A.GATHERING_PLACE, scope_id=None, **kw):
        scope_id = scope_id or {A.GATHERING_PLACE: self.gp.id, A.NATIONAL: self.gh.id}.get(audience)
        data = dict(
            title="YSA Devotional", gathering_place=self.gp, audience_scope=audience, audience_scope_id=scope_id,
            starts_at=self.now + timedelta(days=3), ends_at=self.now + timedelta(days=3, hours=2),
            status=Event.Status.PUBLISHED, created_by=self.national,
        )
        data.update(kw)
        return Event.objects.create(**data)

    def visible(self, user):
        r = self.client_for(user).get("/api/events/")
        self.assertEqual(r.status_code, 200, r.content)
        return {e["title"] for e in r.json()["results"]}


class VisibilityTests(EventFixture):
    def test_audiences(self):
        self.event(A.WARD, self.a1.id, title="ward-a1")
        self.event(A.STAKE, self.stake_a.id, title="stake-a")
        self.event(title="gp-members-only", friends_welcome=False)
        self.event(A.NATIONAL, title="national")
        self.event(title="draft", status=Event.Status.DRAFT)
        self.event(title="past", starts_at=self.now - timedelta(days=2), ends_at=self.now - timedelta(days=1))
        public = {"gp-members-only", "national"}
        self.assertEqual(self.visible(self.m_a1), public | {"ward-a1", "stake-a"})
        self.assertEqual(self.visible(self.m_a2), public | {"stake-a"})
        self.assertEqual(self.visible(self.m_b1), public)
        self.assertEqual(self.visible(self.friend), {"national"})
        self.assertEqual(self.visible(self.member("+233240000030", self.a1, User.Status.PENDING)), public)
        self.assertIn("draft", self.visible(self.gp_admin))

    def test_private_event_detail_is_404(self):
        e = self.event(A.WARD, self.a1.id)
        self.assertEqual(self.client_for(self.m_a2).get(f"/api/events/{e.id}/").status_code, 404)
        self.assertEqual(self.client_for(self.m_a2).post(f"/api/events/{e.id}/register/").status_code, 404)

    def test_requires_onboarding(self):
        self.assertEqual(self.client_for(User.objects.create_user("+233240000099")).get("/api/events/").status_code, 403)

    def test_list_fields_and_filters(self):
        e = self.event(capacity=10)
        Registration.objects.create(event=e, user=self.m_a1, status="confirmed")
        self.event(title="later", starts_at=self.now + timedelta(days=30), ends_at=self.now + timedelta(days=30, hours=1))
        row = self.client_for(self.m_a1).get("/api/events/?mine=1").json()["results"]
        self.assertEqual(len(row), 1)
        row = row[0]
        self.assertEqual((row["confirmed_count"], row["spots_left"], row["my_registration"], row["can_manage"]), (1, 9, "confirmed", False))
        self.assertTrue(row["whatsapp_url"].startswith("https://wa.me/?text="))
        to = (self.now + timedelta(days=10)).date().isoformat()
        self.assertEqual(self.visible(self.m_a1) - {"later"}, {"YSA Devotional"})
        self.assertNotIn("later", {x["title"] for x in self.client_for(self.m_a1).get(f"/api/events/?to={to}").json()["results"]})
        self.assertEqual(self.client_for(self.m_a1).get("/api/events/?from=nope").status_code, 400)


class ManageTests(EventFixture):
    def payload(self, audience, scope_id, **kw):
        data = {
            "title": "Football", "gathering_place": str(self.gp.id), "audience_scope": audience,
            "audience_scope_id": str(scope_id), "starts_at": (self.now + timedelta(days=5)).isoformat(),
            "ends_at": (self.now + timedelta(days=5, hours=2)).isoformat(), "status": "published",
        }
        data.update(kw)
        return data

    def create(self, user, audience, scope_id, **kw):
        return self.client_for(user).post("/api/events/", self.payload(audience, scope_id, **kw), format="json")

    def test_create_scope(self):
        allowed = [
            (self.rep_a1, A.WARD, self.a1.id), (self.stake_leader, A.WARD, self.a2.id),
            (self.stake_leader, A.STAKE, self.stake_a.id), (self.gp_admin, A.GATHERING_PLACE, self.gp.id),
            (self.national, A.NATIONAL, self.gh.id), (self.national, A.STAKE, self.stake_b.id),
        ]
        denied = [
            (self.rep_a1, A.WARD, self.a2.id), (self.rep_a1, A.STAKE, self.stake_a.id),
            (self.stake_leader, A.STAKE, self.stake_b.id), (self.gp_admin, A.NATIONAL, self.gh.id),
            (self.m_a1, A.WARD, self.a1.id), (self.friend, A.GATHERING_PLACE, self.gp.id),
        ]
        for user, audience, sid in allowed:
            r = self.create(user, audience, sid)
            self.assertEqual(r.status_code, 201, (user, audience, r.content))
            self.assertTrue(r.json()["can_manage"])
        for user, audience, sid in denied:
            self.assertEqual(self.create(user, audience, sid).status_code, 400, (user, audience))

    def test_create_validation(self):
        past = (self.now - timedelta(hours=1)).isoformat()
        self.assertIn("starts_at", self.create(self.rep_a1, A.WARD, self.a1.id, starts_at=past).json())
        early_end = (self.now + timedelta(days=4)).isoformat()
        self.assertIn("ends_at", self.create(self.rep_a1, A.WARD, self.a1.id, ends_at=early_end).json())
        late = (self.now + timedelta(days=6)).isoformat()
        self.assertIn("registration_deadline", self.create(self.rep_a1, A.WARD, self.a1.id, registration_deadline=late).json())
        self.assertIn("capacity", self.create(self.rep_a1, A.WARD, self.a1.id, capacity=0).json())
        self.assertIn("status", self.create(self.rep_a1, A.WARD, self.a1.id, status="completed").json())

    def test_edit_and_cancel(self):
        e = self.event(A.WARD, self.a1.id)
        self.assertEqual(self.client_for(self.m_a1).patch(f"/api/events/{e.id}/", {"title": "x"}, format="json").status_code, 404)
        c = self.client_for(self.rep_a1)
        self.assertEqual(c.patch(f"/api/events/{e.id}/", {"title": "Renamed"}, format="json").json()["title"], "Renamed")
        # moving the event to an audience outside the leader's scope is refused
        r = c.patch(f"/api/events/{e.id}/", {"audience_scope_id": str(self.a2.id)}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(c.post(f"/api/events/{e.id}/cancel/").json()["status"], "cancelled")
        self.assertTrue(AuditLog.objects.filter(action="event_cancelled", object_id=e.id).exists())
        self.assertEqual(c.patch(f"/api/events/{e.id}/", {"title": "Again"}, format="json").status_code, 400)
        self.assertEqual(c.post(f"/api/events/{e.id}/cancel/").status_code, 409)


class RegistrationTests(EventFixture):
    def reg(self, user, e):
        return self.client_for(user).post(f"/api/events/{e.id}/register/")

    def test_capacity_waitlist_and_promotion(self):
        e = self.event(capacity=1)
        self.assertEqual(self.reg(self.m_a1, e).json()["status"], "confirmed")
        self.assertEqual(self.reg(self.m_a1, e).json()["status"], "confirmed")  # idempotent
        self.assertEqual(self.reg(self.m_a2, e).json()["status"], "waitlist")
        self.assertEqual(self.client_for(self.m_a1).post(f"/api/events/{e.id}/unregister/").status_code, 200)
        self.assertEqual(Registration.objects.get(event=e, user=self.m_a2).status, "confirmed")
        # can re-register after cancelling; event is full again so goes to waitlist
        self.assertEqual(self.reg(self.m_a1, e).json()["status"], "waitlist")

    def test_raising_capacity_confirms_waitlist_in_order(self):
        e = self.event(capacity=1)
        third = self.member("+233240000014", self.a1)
        self.assertEqual(self.reg(self.friend, e).json()["status"], "confirmed")
        for u in (self.m_a1, self.m_a2, third):
            self.assertEqual(self.reg(u, e).json()["status"], "waitlist")
        c = self.client_for(self.national)
        self.assertEqual(c.patch(f"/api/events/{e.id}/", {"capacity": 3}, format="json").status_code, 200)
        status = dict(Registration.objects.filter(event=e).values_list("user__phone", "status"))
        self.assertEqual(status[self.m_a1.phone], "confirmed")
        self.assertEqual(status[self.m_a2.phone], "confirmed")
        self.assertEqual(status[third.phone], "waitlist")
        c.patch(f"/api/events/{e.id}/", {"capacity": None}, format="json")
        self.assertEqual(Registration.objects.get(event=e, user=third).status, "confirmed")

    def test_refusals(self):
        closed = self.event(registration_deadline=self.now - timedelta(minutes=1))
        cancelled = self.event(status=Event.Status.CANCELLED)
        pending = self.member("+233240000031", self.a1, User.Status.PENDING)
        suspended = self.member("+233240000032", self.a1, User.Status.SUSPENDED)
        open_event = self.event()
        for user, e in [(self.m_a1, closed), (self.m_a1, cancelled), (pending, open_event), (suspended, open_event)]:
            r = self.reg(user, e)
            self.assertEqual(r.status_code, 400, (user, e.title))
            self.assertTrue(r.json()["detail"])
        self.assertEqual(self.client_for(self.m_a1).post(f"/api/events/{open_event.id}/unregister/").status_code, 400)
        self.assertEqual(self.reg(self.friend, open_event).json()["status"], "confirmed")

    def test_approval_flow(self):
        e = self.event(A.WARD, self.a1.id, requires_approval=True, capacity=1)
        rep = self.client_for(self.rep_a1)
        self.assertEqual(self.reg(self.m_a1, e).json()["status"], "pending")
        self.assertEqual(self.reg(self.rep_a1, e).json()["status"], "pending")
        regs = rep.get(f"/api/events/{e.id}/registrations/?status=pending").json()
        self.assertEqual(len(regs), 2)
        first, second = (Registration.objects.get(event=e, user=u) for u in (self.m_a1, self.rep_a1))
        url = lambda r: f"/api/events/{e.id}/registrations/{r.id}/decision/"  # noqa: E731
        self.assertEqual(self.client_for(self.m_a1).post(url(first), {"approve": True}, format="json").status_code, 404)
        self.assertEqual(rep.post(url(first), {"approve": True}, format="json").json()["status"], "confirmed")
        self.assertEqual(rep.post(url(second), {"approve": True}, format="json").json()["status"], "waitlist")  # full
        self.assertEqual(rep.post(url(first), {"approve": False}, format="json").status_code, 400)  # already decided
        self.assertEqual(AuditLog.objects.filter(action__startswith="registration_").count(), 2)

    def test_rejected_cannot_reregister(self):
        e = self.event(requires_approval=True)
        self.reg(self.m_a1, e)
        reg = Registration.objects.get(event=e, user=self.m_a1)
        self.client_for(self.gp_admin).post(f"/api/events/{e.id}/registrations/{reg.id}/decision/", {"approve": False}, format="json")
        self.assertEqual(self.reg(self.m_a1, e).status_code, 400)

    def test_registration_list_hides_phone_unless_allowed(self):
        e = self.event()
        self.m_a2.privacy_show_phone = True
        self.m_a2.save()
        self.reg(self.m_a1, e)
        self.reg(self.m_a2, e)
        rows = self.client_for(self.gp_admin).get(f"/api/events/{e.id}/registrations/").json()
        self.assertEqual([r["phone"] for r in rows], [None, self.m_a2.phone])  # ordered by registration time


class AudienceOptionsTests(EventFixture):
    def options(self, user):
        r = self.client_for(user).get("/api/events/audiences/")
        self.assertEqual(r.status_code, 200, r.content)
        d = r.json()
        return {(a["audience"], a["id"]) for a in d["audiences"]}, {g["id"] for g in d["gathering_places"]}

    def test_ward_rep_gets_their_ward_and_places_serving_it(self):
        audiences, places = self.options(self.rep_a1)
        self.assertEqual(audiences, {("ward", str(self.a1.id))})
        self.assertEqual(places, {str(self.gp.id)})

    def test_member_gets_nothing(self):
        self.assertEqual(self.options(self.m_a1), (set(), set()))

    def test_stake_leader_and_national(self):
        audiences, _ = self.options(self.stake_leader)
        self.assertIn(("stake", str(self.stake_a.id)), audiences)
        self.assertIn(("ward", str(self.a2.id)), audiences)
        self.assertNotIn(("ward", str(self.b1.id)), audiences)
        audiences, _ = self.options(self.national)
        self.assertIn(("national", str(self.gh.id)), audiences)
