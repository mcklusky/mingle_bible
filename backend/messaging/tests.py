import shutil
import tempfile
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone

from community.tests import jpeg
from events.models import CheckIn, Registration
from events.tests import EventFixture
from notifications.models import Notification

from . import rules
from .models import Block, Connection, Message, MessageReport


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
        for u, n in ((self.m_a1, "Ama"), (self.m_a2, "Esi"), (self.m_b1, "Kofi")):
            u.display_name = n
            u.save(update_fields=["display_name"])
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


class PeopleYouMayKnowTests(MessagingFixture):
    def names(self, user):
        r = self.client_for(user).get("/api/people/suggestions/")
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def test_ranked_by_mutual_then_ward_and_dismissable(self):
        from accounts.models import User

        for u, n in ((self.m_a1, "Ama"), (self.m_a2, "Esi"), (self.m_b1, "Kofi")):
            u.display_name = n
            u.save(update_fields=["display_name"])
        self.connect(self.m_a1, self.m_a2)
        self.connect(self.m_b1, self.m_a2)
        same_ward = User.objects.create_user("+233240000031", membership_type="member", ward=self.a1, home_gathering_place=self.gp,
                                             status=User.Status.ACTIVE, display_name="Yaw")
        rows = self.names(self.m_a1)
        ids = [r["id"] for r in rows]
        unfinished = User.objects.create_user("+233240000032", status=User.Status.ACTIVE, home_gathering_place=self.gp, display_name="Kojo")
        nameless = User.objects.create_user("+233240000033", membership_type="member", ward=self.a1, home_gathering_place=self.gp, status=User.Status.ACTIVE)
        rows = self.names(self.m_a1)
        ids = [r["id"] for r in rows]
        self.assertEqual(ids[0], str(self.m_b1.id), rows)  # a mutual connection beats everything
        self.assertIn(str(same_ward.id), ids)
        self.assertNotIn(str(self.m_a2.id), ids)  # already connected
        self.assertNotIn(str(unfinished.id), ids)  # never finished signing up
        self.assertNotIn(str(nameless.id), ids)  # nothing to show on a card
        top = rows[0]
        self.assertEqual((top["mutual"], top["reason"], top["mutual_people"][0]["id"]), (1, "1 mutual connection", str(self.m_a2.id)))
        self.assertEqual(next(r for r in rows if r["id"] == str(same_ward.id))["reason"], "Osu ward")
        self.assertEqual(self.client_for(self.m_a1).post(f"/api/people/suggestions/{same_ward.id}/dismiss/").status_code, 204)
        self.assertNotIn(str(same_ward.id), [r["id"] for r in self.names(self.m_a1)])
        # Sending a request also takes them off the list.
        self.client_for(self.m_a1).post("/api/connections/", {"user_id": str(self.m_b1.id)}, format="json")
        self.assertNotIn(str(self.m_b1.id), [r["id"] for r in self.names(self.m_a1)])

    def test_blocked_hidden_and_only_for_people_who_can_request(self):
        from .models import Block

        self.m_b1.display_name = "Kofi"
        self.m_b1.save(update_fields=["display_name"])
        Block.objects.create(blocker=self.m_b1, blocked=self.m_a1)
        self.assertNotIn(str(self.m_b1.id), [r["id"] for r in self.names(self.m_a1)])
        self.assertEqual(self.names(self.friend), [])  # limited and never checked in: can't send requests yet


class MessageReactionTests(MessagingFixture):
    def test_both_people_react_and_see_each_others_reactions(self):
        self.connect(self.m_a1, self.m_a2)
        mid = self.send(self.m_a1, self.m_a2, "See you Sunday").json()["id"]
        url = f"/api/messages/{mid}/reaction/"
        self.assertEqual(self.client_for(self.m_b1).put(url, {"type": "love"}, format="json").status_code, 404)  # not in this chat
        self.assertEqual(self.client_for(self.m_a2).put(url, {"type": "angry"}, format="json").status_code, 400)
        self.client_for(self.m_a2).put(url, {"type": "love"}, format="json")
        r = self.client_for(self.m_a2).put(url, {"type": "haha"}, format="json")  # changing it replaces, not adds
        self.assertEqual(r.json()["reactions"], [{"type": "haha", "mine": True}])
        self.client_for(self.m_a1).put(url, {"type": "pray"}, format="json")  # the sender can react too
        seen = self.client_for(self.m_a1).get(f"/api/conversations/{self.m_a2.id}/").json()["messages"][0]["reactions"]
        self.assertCountEqual(seen, [{"type": "haha", "mine": False}, {"type": "pray", "mine": True}])
        self.assertEqual(self.client_for(self.m_a2).delete(url).json()["reactions"], [{"type": "pray", "mine": False}])
        Message.objects.filter(pk=mid).update(hidden=True)  # removed by a moderator: reactions hidden, can't react
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/conversations/{self.m_a2.id}/").json()["messages"][0]["reactions"], [])
        self.assertEqual(self.client_for(self.m_a2).put(url, {"type": "love"}, format="json").status_code, 404)


class MessageReplyTests(MessagingFixture):
    def test_reply_quotes_an_earlier_message_in_the_same_chat(self):
        self.connect(self.m_a1, self.m_a2)
        self.connect(self.m_a1, self.m_b1)
        mid = self.send(self.m_a1, self.m_a2, "Are you coming to the fireside?").json()["id"]
        other_chat = self.send(self.m_a1, self.m_b1, "Hi").json()["id"]
        url = f"/api/conversations/{self.m_a1.id}/"
        r = self.client_for(self.m_a2).post(url, {"text": "Yes!", "reply_to": mid}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["reply_to"], {"id": mid, "mine": False, "text": "Are you coming to the fireside?", "hidden": False})
        # A message from another chat (or nonsense) can't be quoted.
        for bad in (other_chat, "nope"):
            self.assertEqual(self.client_for(self.m_a2).post(url, {"text": "x", "reply_to": bad}, format="json").status_code, 400)
        Message.objects.filter(pk=mid).update(hidden=True)  # the quote hides its text once a moderator removes it
        quote = self.client_for(self.m_a1).get(f"/api/conversations/{self.m_a2.id}/").json()["messages"][1]["reply_to"]
        self.assertEqual((quote["mine"], quote["text"], quote["hidden"]), (True, "", True))


CHAT_MEDIA = tempfile.mkdtemp()


@override_settings(MEDIA_ROOT=CHAT_MEDIA)
class MessagePhotoTests(MessagingFixture):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(CHAT_MEDIA, ignore_errors=True)

    def test_send_a_photo_with_or_without_words(self):
        self.connect(self.m_a1, self.m_a2)
        url = f"/api/conversations/{self.m_a2.id}/"
        r = self.client_for(self.m_a1).post(url, {"image": jpeg()}, format="multipart")
        self.assertEqual(r.status_code, 201)
        img = r.json()["image"]
        self.assertRegex(img, r"/media/chat/[0-9a-f]{32}\.webp$")  # re-encoded, unguessable name
        self.assertEqual(Notification.objects.filter(user=self.m_a2).latest("created_at").body, "📷 Photo")
        r = self.client_for(self.m_a1).post(url, {"image": jpeg(), "text": "Fireside pics"}, format="multipart")
        self.assertEqual((r.status_code, r.json()["text"]), (201, "Fireside pics"))
        # Not a photo, or nothing at all: refused.
        bad = SimpleUploadedFile("x.jpg", b"not an image", content_type="image/jpeg")
        self.assertEqual(self.client_for(self.m_a1).post(url, {"image": bad}, format="multipart").status_code, 400)
        self.assertEqual(self.client_for(self.m_a1).post(url, {"text": " "}, format="json").status_code, 400)
        # The other person sees it; a removed message hides the photo too.
        mid = self.client_for(self.m_a2).get(f"/api/conversations/{self.m_a1.id}/").json()["messages"][0]
        self.assertEqual(mid["image"], img)
        Message.objects.filter(pk=mid["id"]).update(hidden=True)
        self.assertIsNone(self.client_for(self.m_a2).get(f"/api/conversations/{self.m_a1.id}/").json()["messages"][0]["image"])


@override_settings(MEDIA_ROOT=CHAT_MEDIA)
class MessageVoiceTests(MessagingFixture):
    def test_send_a_voice_note(self):
        self.connect(self.m_a1, self.m_a2)
        url = f"/api/conversations/{self.m_a2.id}/"
        webm = SimpleUploadedFile("blob", b"\x1a\x45\xdf\xa3" + b"\0" * 200, content_type="audio/webm")
        r = self.client_for(self.m_a1).post(url, {"audio": webm, "audio_seconds": "7.4"}, format="multipart")
        self.assertEqual(r.status_code, 201)
        self.assertRegex(r.json()["audio"], r"/media/chat/voice/[0-9a-f]{32}\.webm$")
        self.assertEqual(r.json()["audio_seconds"], 7)
        self.assertEqual(Notification.objects.filter(user=self.m_a2).latest("created_at").body, "🎤 Voice note")
        # iPhone recordings (m4a) work too; the length is capped at 2 minutes.
        m4a = SimpleUploadedFile("blob", b"\0\0\0\x20ftypM4A " + b"\0" * 200, content_type="audio/mp4")
        r = self.client_for(self.m_a1).post(url, {"audio": m4a, "audio_seconds": "999", "reply_to": r.json()["id"]}, format="multipart")
        self.assertEqual((r.status_code, r.json()["audio_seconds"], r.json()["reply_to"]["text"]), (201, 120, "🎤 Voice note"))
        self.assertTrue(r.json()["audio"].endswith(".m4a"))
        # Something that isn't a recording, even if it claims to be: refused.
        fake = SimpleUploadedFile("x.webm", b"<html>hi</html>", content_type="audio/webm")
        self.assertEqual(self.client_for(self.m_a1).post(url, {"audio": fake}, format="multipart").status_code, 400)
        # A removed message hides the recording.
        mid = self.client_for(self.m_a2).get(f"/api/conversations/{self.m_a1.id}/").json()["messages"][0]["id"]
        Message.objects.filter(pk=mid).update(hidden=True)
        self.assertIsNone(self.client_for(self.m_a2).get(f"/api/conversations/{self.m_a1.id}/").json()["messages"][0]["audio"])


@override_settings(MEDIA_ROOT=CHAT_MEDIA)
class MessageVideoTests(MessagingFixture):
    def test_send_compress_and_show_a_video(self):
        from community.tests_reels import clip, fake_ffmpeg

        from . import video

        self.connect(self.m_a1, self.m_a2)
        url = f"/api/conversations/{self.m_a2.id}/"
        r = self.client_for(self.m_a1).post(url, {"video": clip(), "text": "Look!"}, format="multipart")
        self.assertEqual((r.status_code, r.json()["video_state"], r.json()["video"]), (201, "processing", None))
        self.assertEqual(Notification.objects.filter(user=self.m_a2).latest("created_at").body, "Look!")
        with fake_ffmpeg(seconds="20.2"):
            self.assertEqual(video.process_pending(), 1)
        m = Message.objects.get(pk=r.json()["id"])
        self.assertEqual((m.video_state, m.video_seconds, bool(m.video_source)), ("ready", 20.2, False))
        got = self.client_for(self.m_a2).get(f"/api/conversations/{self.m_a1.id}/").json()["messages"][0]
        self.assertRegex(got["video"], r"/media/chat/video/[0-9a-f]{32}\.mp4$")
        self.assertTrue(got["video_poster"].endswith(".jpg"))
        # Too long: marked failed. Not a video, or too big: refused.
        r = self.client_for(self.m_a1).post(url, {"video": clip()}, format="multipart")
        with fake_ffmpeg(seconds="90"):
            video.process_pending()
        self.assertEqual(Message.objects.get(pk=r.json()["id"]).video_state, "failed")
        bad = clip("notes.txt", kind="text/plain")
        self.assertEqual(self.client_for(self.m_a1).post(url, {"video": bad}, format="multipart").status_code, 400)
        with mock.patch("messaging.views.VIDEO_MAX_BYTES", 1000):
            self.assertEqual(self.client_for(self.m_a1).post(url, {"video": clip()}, format="multipart").status_code, 400)
        # A removed message hides the video.
        Message.objects.filter(pk=got["id"]).update(hidden=True)
        hidden = [x for x in self.client_for(self.m_a2).get(f"/api/conversations/{self.m_a1.id}/").json()["messages"] if x["id"] == got["id"]][0]
        self.assertEqual((hidden["video"], hidden["video_state"]), (None, ""))


class CallTests(MessagingFixture):
    OFFER = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n"

    def start(self, a, b, **extra):
        return self.client_for(a).post("/api/calls/", {"user": str(b.id), "video": True, "offer": self.OFFER, **extra}, format="json")

    @override_settings(VAPID_PRIVATE_KEY="key", VAPID_SUBJECT="https://minglebible.com")
    @mock.patch("pywebpush.webpush")
    def test_push_rings_then_says_missed(self, webpush):
        import json
        from notifications.models import PushSubscription

        PushSubscription.objects.create(user=self.m_a2, endpoint="https://push.example/x", keys={"p256dh": "k", "auth": "a"})
        self.connect(self.m_a1, self.m_a2)
        cid = self.start(self.m_a1, self.m_a2).json()["id"]
        ring = json.loads(webpush.call_args.kwargs["data"])
        self.assertEqual((ring["call"], ring["tag"], ring["link"]), (True, f"call-{cid}", f"/messages/{self.m_a1.id}"))
        self.assertEqual(webpush.call_args.kwargs["headers"], {"Urgency": "high"})
        # Caller cancels: the same notification turns into "missed call", delivered at once (not again by notify_tick).
        self.client_for(self.m_a1).post(f"/api/calls/{cid}/end/")
        missed = json.loads(webpush.call_args.kwargs["data"])
        self.assertEqual(missed["tag"], f"call-{cid}")
        self.assertIn("Missed video call", missed["title"])
        n = Notification.objects.get(user=self.m_a2, title__startswith="Missed")
        self.assertTrue(n.sent_push and n.delivered_at)

    def test_incoming_reports_newest_unread_message(self):
        self.connect(self.m_a1, self.m_a2)
        latest = lambda u: self.client_for(u).get("/api/calls/incoming/").json()["latest_message"]
        self.assertIsNone(latest(self.m_a2))
        self.send(self.m_a1, self.m_a2, "one")
        first = latest(self.m_a2)
        mid = self.send(self.m_a1, self.m_a2, "two").json()["id"]
        self.assertEqual(latest(self.m_a2), mid)
        self.assertNotEqual(first, mid)
        self.assertIsNone(latest(self.m_a1))  # my own messages don't count
        self.client_for(self.m_a2).get(f"/api/conversations/{self.m_a1.id}/")  # reading them clears it
        self.assertIsNone(latest(self.m_a2))

    def test_incoming_reports_newest_unread_notification(self):
        from notifications.service import notify

        latest = lambda: self.client_for(self.m_a2).get("/api/calls/incoming/").json()["latest_notification"]
        self.assertIsNone(latest())
        notify([self.m_a2], Notification.Type.ANNOUNCEMENT, "Fireside on Sunday")
        n = Notification.objects.get(user=self.m_a2, title="Fireside on Sunday")
        self.assertEqual(latest(), str(n.id))
        notify([self.m_a2], Notification.Type.MESSAGE, "New message")  # has its own sound: not counted
        self.assertEqual(latest(), str(n.id))
        n.read_at = timezone.now()
        n.save()
        self.assertIsNone(latest())

    def test_incoming_reports_newest_connection_request(self):
        latest = lambda u: self.client_for(u).get("/api/calls/incoming/").json()["latest_request"]
        self.assertIsNone(latest(self.m_a2))
        cid = self.client_for(self.m_a1).post("/api/connections/", {"user_id": str(self.m_a2.id)}, format="json").json()["id"]
        self.assertEqual(latest(self.m_a2), cid)
        self.assertIsNone(latest(self.m_a1))  # not for the person asking
        self.client_for(self.m_a2).post(f"/api/connections/{cid}/", {"action": "accept"}, format="json")
        self.assertIsNone(latest(self.m_a2))  # accepted: nothing waiting any more

    def test_ring_answer_hang_up(self):
        # Not connected: can't call.
        self.assertEqual(self.start(self.m_a1, self.m_a2).status_code, 400)
        self.connect(self.m_a1, self.m_a2)
        r = self.start(self.m_a1, self.m_a2)
        self.assertEqual((r.status_code, r.json()["state"], r.json()["video"]), (201, "ringing", True))
        cid = r.json()["id"]
        inc = self.client_for(self.m_a2).get("/api/calls/incoming/").json()["call"]
        self.assertEqual((inc["id"], inc["offer"], inc["user"]["id"]), (cid, self.OFFER, str(self.m_a1.id)))
        # Only the callee answers; strangers can't see the call.
        self.assertEqual(self.client_for(self.m_a1).post(f"/api/calls/{cid}/answer/", {"answer": self.OFFER}, format="json").status_code, 400)
        self.assertEqual(self.client_for(self.friend).get(f"/api/calls/{cid}/").status_code, 404)
        r = self.client_for(self.m_a2).post(f"/api/calls/{cid}/answer/", {"answer": "v=0\r\nanswer"}, format="json")
        self.assertEqual(r.json()["state"], "active")
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/calls/{cid}/").json()["answer"], "v=0\r\nanswer")
        self.assertIsNone(self.client_for(self.m_a2).get("/api/calls/incoming/").json()["call"])
        self.assertEqual(self.client_for(self.m_a2).post(f"/api/calls/{cid}/end/").json()["state"], "ended")
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/calls/{cid}/").json()["state"], "ended")

    def test_decline_missed_and_blocked(self):
        from datetime import timedelta

        from .models import Call

        self.connect(self.m_a1, self.m_a2)
        cid = self.start(self.m_a1, self.m_a2).json()["id"]
        self.assertEqual(self.client_for(self.m_a2).post(f"/api/calls/{cid}/end/").json()["state"], "declined")
        # Unanswered for 45 s: missed, with a notification.
        cid = self.start(self.m_a1, self.m_a2, video=False).json()["id"]
        Call.objects.filter(pk=cid).update(created_at=timezone.now() - timedelta(seconds=60))
        self.assertIsNone(self.client_for(self.m_a2).get("/api/calls/incoming/").json()["call"])
        self.assertEqual(Call.objects.get(pk=cid).state, "missed")
        self.assertTrue(Notification.objects.filter(user=self.m_a2, title__startswith="Missed voice call").exists())
        # Bad offer, or blocked: refused.
        self.assertEqual(self.start(self.m_a1, self.m_a2, offer="<script>").status_code, 400)
        Block.objects.create(blocker=self.m_a2, blocked=self.m_a1)
        self.assertEqual(self.start(self.m_a1, self.m_a2).status_code, 404)

    def test_call_ends_when_one_side_goes_quiet(self):
        from datetime import timedelta

        from .models import Call

        self.connect(self.m_a1, self.m_a2)
        cid = self.start(self.m_a1, self.m_a2).json()["id"]
        self.client_for(self.m_a2).post(f"/api/calls/{cid}/answer/", {"answer": self.OFFER}, format="json")
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/calls/{cid}/").json()["state"], "active")
        # The callee's app closed: no check-ins for a minute. The caller's next check ends the call,
        # and the callee can be called again.
        Call.objects.filter(pk=cid).update(callee_seen=timezone.now() - timedelta(minutes=1))
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/calls/{cid}/").json()["state"], "ended")
        self.assertEqual(self.start(self.m_a1, self.m_a2).status_code, 201)

    def test_recording_notice(self):
        self.connect(self.m_a1, self.m_a2)
        cid = self.start(self.m_a1, self.m_a2).json()["id"]
        rec = f"/api/calls/{cid}/recording/"
        self.assertEqual(self.client_for(self.m_a1).post(rec, {"on": True}, format="json").status_code, 400)  # not connected yet
        self.client_for(self.m_a2).post(f"/api/calls/{cid}/answer/", {"answer": self.OFFER}, format="json")
        self.assertEqual(self.client_for(self.m_a1).post(rec, {"on": True}, format="json").status_code, 200)
        # The other person is told who is recording, and can't take over or switch it off for them.
        self.assertEqual(self.client_for(self.m_a2).get(f"/api/calls/{cid}/").json()["recording_by"]["id"], str(self.m_a1.id))
        self.assertEqual(self.client_for(self.m_a2).post(rec, {"on": True}, format="json").status_code, 400)
        self.client_for(self.m_a2).post(rec, {"on": False}, format="json")
        self.assertIsNotNone(self.client_for(self.m_a2).get(f"/api/calls/{cid}/").json()["recording_by"])
        self.client_for(self.m_a1).post(rec, {"on": False}, format="json")
        self.assertIsNone(self.client_for(self.m_a2).get(f"/api/calls/{cid}/").json()["recording_by"])
        self.assertEqual(self.client_for(self.friend).post(rec, {"on": True}, format="json").status_code, 404)

    def test_turn_credentials(self):
        with override_settings(TURN_HOST="turn.example", TURN_SECRET="s3cret"):
            servers = self.client_for(self.m_a1).get("/api/calls/ice/").json()["ice_servers"]
        turn = servers[-1]
        self.assertTrue(turn["urls"][0].startswith("turn:turn.example:3478"))
        self.assertTrue(turn["username"].endswith(f":{self.m_a1.id}") and turn["credential"])
