from datetime import timedelta

from events.models import CheckIn, Event, Registration
from events.tests import EventFixture
from learning.models import Course, Enrollment

from .models import ServiceHours

K = Event.Kind


class TempleTripTests(EventFixture):
    def test_pickup_point_required_and_listed(self):
        trip = self.event(kind=K.TEMPLE_TRIP, title="Accra Temple trip", capacity=2, pickup_points=["Osu chapel", "Madina"])
        url = f"/api/events/{trip.id}/register/"
        self.assertEqual(self.client_for(self.m_a1).post(url, {}, format="json").status_code, 400)
        self.assertEqual(self.client_for(self.m_a1).post(url, {"pickup_point": "Kumasi"}, format="json").status_code, 400)
        self.assertEqual(self.client_for(self.m_a1).post(url, {"pickup_point": "Madina"}, format="json").json()["status"], "confirmed")
        regs = self.client_for(self.national).get(f"/api/events/{trip.id}/registrations/").json()
        self.assertEqual(regs[0]["pickup_point"], "Madina")
        kinds = {e["kind"] for e in self.client_for(self.m_a1).get("/api/events/?kind=temple_trip").json()["results"]}
        self.assertEqual(kinds, {"temple_trip"})
        r = self.client_for(self.national).patch(f"/api/events/{trip.id}/", {"pickup_points": [""]}, format="json")
        self.assertEqual(r.status_code, 400)


class ServiceHoursTests(EventFixture):
    def test_hours_auto_approved_when_checked_in_else_reviewed(self):
        project = self.event(kind=K.SERVICE, title="Beach clean-up", starts_at=self.now - timedelta(days=1), ends_at=self.now - timedelta(hours=20))
        reg = Registration.objects.create(event=project, user=self.m_a1, status="confirmed")
        CheckIn.objects.create(event=project, user=self.m_a1, registration=reg, method="qr", checked_in_at=project.starts_at)
        c = self.client_for(self.m_a1)
        day = str((self.now - timedelta(days=1)).date())
        r = c.post("/api/service-hours/", {"event": str(project.id), "date": day, "hours": "3", "description": "Clean-up"}, format="json")
        self.assertEqual(r.json()["status"], "approved")
        r = c.post("/api/service-hours/", {"date": day, "hours": "2", "description": "Helped a neighbour move"}, format="json")
        self.assertEqual(r.json()["status"], "pending")
        self.assertEqual(c.post("/api/service-hours/", {"date": str((self.now + timedelta(days=2)).date()), "hours": "2", "description": "x"}, format="json").status_code, 400)
        self.assertEqual(c.post("/api/service-hours/", {"date": day, "hours": "30", "description": "x"}, format="json").status_code, 400)
        activity = self.event()
        self.assertEqual(c.post("/api/service-hours/", {"event": str(activity.id), "date": day, "hours": "1", "description": "x"}, format="json").status_code, 400)

        pending = self.client_for(self.gp_admin).get("/api/service-hours/review/").json()
        self.assertEqual(len(pending), 1)
        self.assertEqual(self.client_for(self.m_a2).get("/api/service-hours/review/").json(), [])
        self.client_for(self.gp_admin).post(f"/api/service-hours/{pending[0]['id']}/", {"approve": True}, format="json")
        self.assertEqual(c.get("/api/service-hours/").json()["approved_total"], "5.0")


class PassportTests(EventFixture):
    def test_stamps_from_attendance_classes_and_service(self):
        for kind in (K.ACTIVITY, K.TEMPLE_TRIP):
            e = self.event(kind=kind, title=kind)
            reg = Registration.objects.create(event=e, user=self.m_a1, status="confirmed")
            CheckIn.objects.create(event=e, user=self.m_a1, registration=reg, method="qr", checked_in_at=e.starts_at)
        course = Course.objects.create(gathering_place=self.gp, title="Institute", category="institute", created_by=self.gp_admin, is_published=True)
        Enrollment.objects.create(course=course, user=self.m_a1, status="completed", completed_at=self.now)
        ServiceHours.objects.create(user=self.m_a1, gathering_place=self.gp, date=self.now.date(), hours=4, description="x", status="approved")
        p = self.client_for(self.m_a1).get("/api/passport/").json()
        self.assertEqual((p["counts"]["event"], p["counts"]["temple"], p["counts"]["class"]), (1, 1, 1))
        self.assertEqual((p["service_hours"], p["places_visited"]), ("4.0", 1))
