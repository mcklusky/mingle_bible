from events.models import CheckIn, Registration
from events.tests import EventFixture
from notifications.models import Notification

from . import rules
from .models import Connection, Message, MessageReport


class MessagingFixture(EventFixture):
    def connect(self, a, b):
        r = self.client_for(a).post("/api/connections/", {"user_id": str(b.id)}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        conn = Connection.objects.get(pk=r.json()["id"])
        if conn.status == "pending":
            self.assertEqual(self.client_for(b).post(f"/api/connections/{conn.id}/", {"action": "accept"}, format="json").status_code, 200)
        return conn

    def send(self, a, b, text="Hi!"):
        return self.client_for(a).post(f"/api/conversations/{b.id}/", {"text": text}, format="json")


class ConnectionTests(MessagingFixture):
    def test_message_only_when_connected(self):
        self.assertEqual(self.send(self.m_a1, self.m_a2).status_code, 400)
        self.client_for(self.m_a1).post("/api/connections/", {"user_id": str(self.m_a2.id)}, format="json")
        self.assertEqual(self.send(self.m_a1, self.m_a2).status_code, 400)  # still pending
        incoming = self.client_for(self.m_a2).get("/api/connections/").json()["incoming"]
        self.assertEqual(len(incoming), 1)
        self.client_for(self.m_a2).post(f"/api/connections/{incoming[0]['id']}/", {"action": "accept"}, format="json")
        self.assertEqual(self.send(self.m_a1, self.m_a2, "Hello").status_code, 201)
        self.assertEqual(self.send(self.m_a2, self.m_a1, "Hey").status_code, 201)
        thread = self.client_for(self.m_a2).get(f"/api/conversations/{self.m_a1.id}/").json()
        self.assertEqual([m["text"] for m in thread["messages"]], ["Hello", "Hey"])
        convos = self.client_for(self.m_a1).get("/api/conversations/").json()
        self.assertEqual((convos[0]["unread"], convos[0]["last"]["text"]), (1, "Hey"))  # m_a1 hasn't opened it yet
        # one unread notification per conversation, not per message
        self.send(self.m_a1, self.m_a2, "Again")
        self.assertEqual(Notification.objects.filter(user=self.m_a2, type="message").count(), 1)

    def test_friend_needs_attendance_to_request_but_can_accept(self):
        r = self.client_for(self.friend).post("/api/connections/", {"user_id": str(self.m_a1.id)}, format="json")
        self.assertEqual(r.status_code, 400)
        self.connect(self.m_a1, self.friend)  # friend can accept
        self.assertEqual(self.send(self.friend, self.m_a1).status_code, 201)
        e = self.event()
        reg = Registration.objects.create(event=e, user=self.friend, status="confirmed")
        CheckIn.objects.create(event=e, user=self.friend, registration=reg, method="manual", checked_in_at=e.starts_at)
        self.assertEqual(self.client_for(self.friend).post("/api/connections/", {"user_id": str(self.m_a2.id)}, format="json").status_code, 201)

    def test_decline_block_and_limits(self):
        c = Connection.objects.create(requester=self.m_a1, addressee=self.m_a2)
        self.client_for(self.m_a2).post(f"/api/connections/{c.id}/", {"action": "decline"}, format="json")
        self.assertEqual(self.client_for(self.m_a1).post("/api/connections/", {"user_id": str(self.m_a2.id)}, format="json").status_code, 400)

        self.connect(self.m_a1, self.m_b1)
        self.client_for(self.m_b1).post("/api/blocks/", {"user_id": str(self.m_a1.id)}, format="json")
        self.assertEqual(self.send(self.m_a1, self.m_b1).status_code, 404)  # hidden after a block
        self.assertNotIn(str(self.m_b1.id), [p["id"] for p in self.client_for(self.m_a1).get("/api/people/?q=").json()])
        self.client_for(self.m_b1).delete(f"/api/blocks/{self.m_a1.id}/")
        self.assertEqual(self.send(self.m_a1, self.m_b1).status_code, 400)  # unblocked but no longer connected

        for i in range(rules.REQUESTS_PER_DAY):
            u = self.member(f"+23324100{i:04d}", self.a1)
            Connection.objects.create(requester=self.rep_a1, addressee=u)
        self.assertEqual(self.client_for(self.rep_a1).post("/api/connections/", {"user_id": str(self.m_a2.id)}, format="json").status_code, 400)

    def test_report_message_goes_to_moderators(self):
        self.connect(self.m_a1, self.m_a2)
        msg_id = self.send(self.m_a1, self.m_a2, "rude thing").json()["id"]
        self.assertEqual(self.client_for(self.m_a1).post(f"/api/messages/{msg_id}/report/", {"reason": "harassment"}, format="json").status_code, 404)
        self.assertEqual(self.client_for(self.m_a2).post(f"/api/messages/{msg_id}/report/", {"reason": "harassment"}, format="json").status_code, 201)
        queue = self.client_for(self.gp_admin).get("/api/moderation/messages/").json()
        self.assertEqual(queue[0]["message"]["text"], "rude thing")
        self.assertEqual(self.client_for(self.m_b1).get("/api/moderation/messages/").json(), [])
        self.client_for(self.gp_admin).post(f"/api/moderation/messages/{queue[0]['id']}/", {"action": "hide"}, format="json")
        self.assertTrue(Message.objects.get(pk=msg_id).hidden)
        self.assertEqual(MessageReport.objects.get().status, "actioned")
        thread = self.client_for(self.m_a2).get(f"/api/conversations/{self.m_a1.id}/").json()
        self.assertEqual(thread["messages"][0]["text"], "")
