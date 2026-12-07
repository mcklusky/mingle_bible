from datetime import timedelta

from events.tests import EventFixture
from messaging.models import Connection

from .models import Business, MentorProfile


class CareerHubTests(EventFixture):
    def test_leaders_post_members_read(self):
        data = {"kind": "job", "title": "Junior accountant", "description": "Full time in Osu.", "gathering_place": str(self.gp.id)}
        self.assertEqual(self.client_for(self.m_a1).post("/api/opportunities/", data, format="json").status_code, 403)
        self.assertEqual(self.client_for(self.gp_admin).post("/api/opportunities/", data, format="json").status_code, 201)
        old = dict(data, title="Closed", closes_on=str((self.now - timedelta(days=2)).date()))
        self.client_for(self.gp_admin).post("/api/opportunities/", old, format="json")
        rows = self.client_for(self.m_a1).get("/api/opportunities/").json()
        self.assertEqual([r["title"] for r in rows], ["Junior accountant"])
        self.assertFalse(rows[0]["can_delete"])
        self.assertEqual(self.client_for(self.m_a1).delete(f"/api/opportunities/{rows[0]['id']}/").status_code, 404)
        self.assertEqual(self.client_for(self.gp_admin).delete(f"/api/opportunities/{rows[0]['id']}/").status_code, 204)

    def test_business_listed_after_approval(self):
        c = self.client_for(self.m_a1)
        r = c.post("/api/businesses/", {"name": "Ama's Kitchen", "category": "Catering", "description": "Jollof for events"}, format="json")
        self.assertEqual(r.json()["status"], "pending")
        self.assertEqual(self.client_for(self.m_a2).get("/api/businesses/").json()["results"], [])
        self.assertEqual(self.client_for(self.friend).post("/api/businesses/", {"name": "x", "category": "x", "description": "x"}, format="json").status_code, 400)
        review = self.client_for(self.gp_admin).get("/api/listings/review/").json()
        self.assertEqual(len(review["businesses"]), 1)
        self.client_for(self.gp_admin).post(f"/api/listings/business/{r.json()['id']}/", {"approve": True}, format="json")
        self.assertEqual(len(self.client_for(self.m_a2).get("/api/businesses/?q=cater").json()["results"]), 1)
        c.patch(f"/api/businesses/{r.json()['id']}/", {"description": "Now with waakye"}, format="json")
        self.assertEqual(Business.objects.get().status, "pending")


class MentorshipTests(EventFixture):
    def test_request_accept_connects(self):
        mentor = self.client_for(self.m_a1)
        mentor.put("/api/mentors/", {"topics": "Careers, Study", "bio": "Accountant, happy to help."}, format="json")
        mentee = self.client_for(self.m_a2)
        self.assertEqual(mentee.get("/api/mentors/").json()["results"], [])
        profile = MentorProfile.objects.get()
        self.client_for(self.gp_admin).post(f"/api/listings/mentor/{profile.id}/", {"approve": True}, format="json")
        self.assertEqual(len(mentee.get("/api/mentors/").json()["results"]), 1)
        mentor.put("/api/mentors/", {"topics": "Careers, Study", "bio": "Accountant, happy to help.", "available": True}, format="json")
        self.assertEqual(MentorProfile.objects.get().status, "approved")  # unchanged text stays approved

        ask = {"mentor": str(self.m_a1.id), "topic": "Careers", "message": "CV help please"}
        m = mentee.post("/api/mentorships/", ask, format="json").json()
        self.assertEqual(mentee.post("/api/mentorships/", ask, format="json").status_code, 400)
        self.assertEqual(mentee.post(f"/api/mentorships/{m['id']}/", {"action": "accept"}, format="json").status_code, 400)
        self.assertEqual(mentor.post(f"/api/mentorships/{m['id']}/", {"action": "accept"}, format="json").json()["status"], "active")
        self.assertEqual(Connection.objects.get().status, "accepted")
        self.assertEqual(self.client_for(self.m_b1).post(f"/api/mentorships/{m['id']}/", {"action": "end"}, format="json").status_code, 404)
        self.assertEqual(mentee.post(f"/api/mentorships/{m['id']}/", {"action": "end"}, format="json").json()["status"], "ended")

    def test_unapproved_mentor_cannot_be_asked(self):
        self.client_for(self.m_a1).put("/api/mentors/", {"topics": "Careers", "bio": "Hi"}, format="json")
        r = self.client_for(self.m_a2).post("/api/mentorships/", {"mentor": str(self.m_a1.id), "topic": "Careers"}, format="json")
        self.assertEqual(r.status_code, 400)
