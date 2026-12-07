from datetime import timedelta

from accounts.models import RoleAssignment
from events.models import CheckIn, Event, Registration
from events.tests import EventFixture
from org.models import Region, Stake

Role, Scope = RoleAssignment.Role, RoleAssignment.Scope
A = Event.Audience


class RegionTests(EventFixture):
    def setUp(self):
        super().setUp()
        self.region = self.stake_a.region
        self.regional = self.leader("+233200000009", Role.REGIONAL_LEADER, Scope.REGION, self.region.id)
        self.regional.membership_type = "member"
        self.regional.save(update_fields=["membership_type"])

    def test_regional_leader_runs_multi_stake_conference(self):
        audiences = self.client_for(self.regional).get("/api/events/audiences/").json()["audiences"]
        self.assertIn(("region", str(self.region.id)), {(a["audience"], a["id"]) for a in audiences})
        ev = self.event(A.REGION, self.region.id, title="Greater Accra YSA conference", kind=Event.Kind.CONFERENCE,
                        starts_at=self.now + timedelta(days=10), ends_at=self.now + timedelta(days=11), created_by=self.regional)
        self.assertIn(ev.title, self.visible(self.m_a1))
        self.assertNotIn(ev.title, self.visible(self.friend))
        other_region = Region.objects.create(country=self.gh, name="Ashanti")
        far = self.member("+233240000099", Stake.objects.create(region=other_region, name="Kumasi").wards.create(name="Bantama"))
        self.assertNotIn(ev.title, self.visible(far))

        agenda = [{"starts_at": (ev.starts_at + timedelta(hours=1)).isoformat(), "title": "Opening session", "speaker": "Elder A"},
                  {"starts_at": ev.starts_at.isoformat(), "title": "Registration desk", "room": "Foyer"}]
        url = f"/api/events/{ev.id}/agenda/"
        self.assertEqual(self.client_for(self.m_a1).put(url, agenda, format="json").status_code, 404)
        r = self.client_for(self.regional).put(url, agenda, format="json")
        self.assertEqual([x["title"] for x in r.json()], ["Registration desk", "Opening session"])
        bad = [{"starts_at": (ev.starts_at + timedelta(days=5)).isoformat(), "title": "Too late"}]
        self.assertEqual(self.client_for(self.regional).put(url, bad, format="json").status_code, 400)
        self.assertEqual(len(self.client_for(self.m_a1).get(url).json()), 2)

    def test_analytics_scoped_and_aggregate(self):
        self.assertEqual(self.client_for(self.m_a1).get("/api/analytics/").status_code, 403)
        ev = self.event(starts_at=self.now - timedelta(days=2), ends_at=self.now - timedelta(days=2, hours=-2))
        reg = Registration.objects.create(event=ev, user=self.m_a1, status="confirmed")
        CheckIn.objects.create(event=ev, user=self.m_a1, registration=reg, method="qr", checked_in_at=ev.starts_at)
        data = self.client_for(self.national).get("/api/analytics/").json()
        self.assertGreaterEqual(data["people"]["members"], 3)
        self.assertEqual(data["people"]["active_90"], 1)
        self.assertEqual(sum(m["count"] for m in data["checkins_by_month"]), 1)
        self.assertEqual(len(data["signups_by_month"]), 12)
        self.assertTrue(data["breakdown"]["rows"])
        self.assertEqual(self.client_for(self.regional).get("/api/analytics/").status_code, 200)
