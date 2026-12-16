import shutil
import tempfile
from datetime import timedelta

from django.test import override_settings
from django.utils import timezone

from accounts.models import User
from messaging.models import Block, Connection
from moderation.models import Report
from org.models import GatheringPlace

from .models import StatusUpdate
from .tests import FeedFixture, jpeg

MEDIA = tempfile.mkdtemp()


@override_settings(MEDIA_ROOT=MEDIA)
class StatusTests(FeedFixture):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def add(self, user, **data):
        return self.client_for(user).post("/api/statuses/", data or {"text": "Good morning"})

    def people(self, user):
        return [p["author"]["id"] for p in self.client_for(user).get("/api/statuses/").json()]

    def test_post_text_or_photo_and_rules(self):
        self.assertEqual(self.add(self.m_a1).status_code, 201)
        r = self.add(self.m_a2, upload_image=jpeg(), text="")
        self.assertEqual(r.status_code, 201)
        self.assertTrue(r.json()["image"])
        self.assertEqual(self.add(self.m_a1, text="  ").status_code, 400)
        self.assertEqual(self.add(self.m_a1, text="x" * 201).status_code, 400)
        pending = self.member("+233241000099", self.a1, User.Status.PENDING)
        self.assertEqual(self.add(pending).status_code, 403)

    def test_who_sees_it(self):
        self.add(self.m_a1)
        elsewhere = User.objects.create_user("+233241000098", membership_type="member", status=User.Status.ACTIVE,
                                             home_gathering_place=GatheringPlace.objects.create(name="Kumasi"))
        self.assertIn(str(self.m_a1.id), self.people(self.m_a2))  # same gathering place
        self.assertEqual(self.people(elsewhere), [])
        Connection.objects.create(requester=elsewhere, addressee=self.m_a1, status=Connection.Status.ACCEPTED)
        self.assertEqual(self.people(elsewhere), [str(self.m_a1.id)])  # connections see it too
        Block.objects.create(blocker=self.m_a2, blocked=self.m_a1)
        self.assertNotIn(str(self.m_a1.id), self.people(self.m_a2))

    def test_me_first_and_expiry_and_delete(self):
        self.add(self.m_a2)
        mine = self.add(self.m_a1).json()["id"]
        self.assertEqual(self.people(self.m_a1)[0], str(self.m_a1.id))
        StatusUpdate.objects.filter(author=self.m_a2).update(expires_at=timezone.now() - timedelta(minutes=1))
        self.assertEqual(self.people(self.m_a1), [str(self.m_a1.id)])
        self.assertEqual(self.client_for(self.m_a2).delete(f"/api/statuses/{mine}/").status_code, 404)  # not theirs
        self.assertEqual(self.client_for(self.m_a1).delete(f"/api/statuses/{mine}/").status_code, 204)
        self.assertEqual(self.people(self.m_a1), [])

    def test_friend_needs_review_and_reports_reach_moderators(self):
        r = self.add(self.friend).json()
        self.assertEqual(r["status"], "pending_review")
        self.assertNotIn(str(self.friend.id), self.people(self.m_a1))
        queue = self.client_for(self.moderator).get("/api/moderation/queue/").json()
        self.assertEqual([s["id"] for s in queue["pending_statuses"]], [r["id"]])
        sid = self.add(self.m_a1).json()["id"]
        self.assertEqual(self.client_for(self.m_a2).post("/api/reports/", {"target_type": "status", "target_id": sid, "reason": "spam"}, format="json").status_code, 201)
        queue = self.client_for(self.moderator).get("/api/moderation/queue/").json()
        self.assertEqual([x["target"]["id"] for x in queue["reports"] if x["target_type"] == "status"], [sid])
        hide = self.client_for(self.moderator).post(f"/api/moderation/status/{sid}/", {"action": "hide", "reason": "spam"}, format="json")
        self.assertEqual(hide.status_code, 200)
        self.assertNotIn(str(self.m_a1.id), self.people(self.m_a2))
        self.assertEqual(Report.objects.get(target_id=sid).status, Report.Status.ACTIONED)
