from datetime import timedelta

from community.models import Group, Post
from events.models import Event, Registration
from events.tests import EventFixture
from messaging.models import Connection, Conversation, Message
from notifications.models import Notification

A = Event.Audience


class HubTests(EventFixture):
    def test_search_respects_visibility(self):
        self.event(title="Choir practice")
        self.event(A.WARD, self.b1.id, title="Choir for another ward")
        Group.objects.create(gathering_place=self.gp, name="Choir club", created_by=self.gp_admin)
        Post.objects.create(author=self.gp_admin, feed_type="gathering_place", feed_id=self.gp.id, text="Choir tonight!")
        r = self.client_for(self.m_a1).get("/api/search/?q=choir").json()
        self.assertEqual([e["title"] for e in r["events"]], ["Choir practice"])
        self.assertEqual(len(r["groups"]), 1)
        self.assertEqual(len(r["posts"]), 1)
        self.assertEqual(self.client_for(self.m_a1).get("/api/search/?q=c").json()["events"], [])
        self.m_a2.display_name = "Kofi Choirboy"
        self.m_a2.save(update_fields=["display_name"])
        names = [p["display_name"] for p in self.client_for(self.m_a1).get("/api/search/?q=choir").json()["people"]]
        self.assertEqual(names, ["Kofi Choirboy"])

    def test_badges(self):
        Notification.objects.create(user=self.m_a1, type="announcement", title="Hi")
        Connection.objects.create(requester=self.m_a2, addressee=self.m_a1)
        a, b = sorted([self.m_a1, self.m_a2], key=lambda u: u.pk)
        conv = Conversation.objects.create(user_a=a, user_b=b)
        Message.objects.create(conversation=conv, sender=self.m_a2, text="Hello")
        Message.objects.create(conversation=conv, sender=self.m_a1, text="Mine")
        self.assertEqual(self.client_for(self.m_a1).get("/api/badges/").json(), {"notifications": 1, "messages": 1, "requests": 1})

    def test_leader_dashboard(self):
        self.assertEqual(self.client_for(self.m_a1).get("/api/leader/dashboard/").status_code, 403)
        ev = self.event(title="Games night", capacity=10, requires_approval=True)
        Registration.objects.create(event=ev, user=self.m_a1, status="pending")
        d = self.client_for(self.gp_admin).get("/api/leader/dashboard/").json()
        counts = {a["key"]: a["count"] for a in d["attention"]}
        self.assertEqual(counts["registrations"], 1)
        self.assertEqual(d["upcoming"][0]["waiting"], 1)
        self.assertEqual(d["week"]["registrations"]["now"], 1)
        self.assertTrue(any(a["kind"] == "registration" for a in d["activity"]))
