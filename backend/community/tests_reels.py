import shutil
import subprocess
import tempfile
from pathlib import Path
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings

from messaging.models import Block

from . import reel_video
from .models import Reel
from .tests import FeedFixture

MEDIA = tempfile.mkdtemp()


def clip(name="clip.mp4", size=2048, kind="video/mp4"):
    return SimpleUploadedFile(name, b"\0" * size, content_type=kind)


def fake_ffmpeg(seconds="12.4"):
    """Stand-in for ffprobe/ffmpeg: report a duration, and write the output file ffmpeg was asked for."""
    def run(args, **kw):
        if args[0] == "ffprobe":
            return subprocess.CompletedProcess(args, 0, stdout=f'{{"format": {{"duration": "{seconds}"}}}}'.encode())
        Path(args[-1]).write_bytes(b"out")
        return subprocess.CompletedProcess(args, 0, stdout=b"")
    return mock.patch("community.reel_video.subprocess.run", side_effect=run)


@override_settings(MEDIA_ROOT=MEDIA)
class ReelTests(FeedFixture):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def upload(self, user, **data):
        return self.client_for(user).post("/api/reels/", {"upload": clip(), "text": "Sunday vibes", **data})

    def ids(self, user):
        return [r["id"] for r in self.client_for(user).get("/api/reels/").json()["results"]]

    def test_upload_compress_and_show(self):
        r = self.upload(self.m_a1)
        self.assertEqual((r.status_code, r.json()["state"]), (201, "processing"))
        rid = r.json()["id"]
        self.assertEqual(self.ids(self.m_a2), [])  # not shown to others until compressed
        self.assertEqual(self.ids(self.m_a1), [rid])  # the author sees it processing
        with fake_ffmpeg():
            self.assertEqual(reel_video.process_pending(), 1)
        reel = Reel.objects.get(pk=rid)
        self.assertEqual((reel.state, reel.duration, bool(reel.source)), ("ready", 12.4, False))
        self.assertTrue(reel.video.name.endswith(".mp4") and reel.poster.name.endswith(".jpg"))
        self.assertEqual(self.ids(self.m_a2), [rid])
        Block.objects.create(blocker=self.m_a2, blocked=self.m_a1)
        self.assertEqual(self.ids(self.m_a2), [])

    def test_too_long_or_not_a_video_fails_with_a_reason(self):
        rid = self.upload(self.m_a1).json()["id"]
        with fake_ffmpeg(seconds="45"):
            reel_video.process_pending()
        reel = Reel.objects.get(pk=rid)
        self.assertEqual(reel.state, "failed")
        self.assertIn("30 seconds", reel.fail_reason)
        self.assertEqual(self.upload(self.m_a1, upload=clip("notes.txt", kind="text/plain")).status_code, 400)
        with mock.patch("community.reels.MAX_BYTES", 1000):
            self.assertEqual(self.upload(self.m_a1).status_code, 400)

    def test_incoming_reports_newest_reel_like_or_comment(self):
        rid = self.upload(self.m_a1).json()["id"]
        with fake_ffmpeg():
            reel_video.process_pending()
        latest = lambda: self.client_for(self.m_a1).get("/api/calls/incoming/").json()["latest_reel_activity"]
        self.assertIsNone(latest())
        self.client_for(self.m_a1).put(f"/api/reels/{rid}/like/")  # my own like doesn't count
        self.assertIsNone(latest())
        self.client_for(self.m_a2).put(f"/api/reels/{rid}/like/")
        liked = latest()
        self.assertTrue(liked.startswith("ReelLike:"))
        self.client_for(self.m_a2).post(f"/api/reels/{rid}/comments/", {"text": "Nice"}, format="json")
        self.assertTrue(latest().startswith("ReelComment:"))
        self.assertIsNone(self.client_for(self.m_a2).get("/api/calls/incoming/").json()["latest_reel_activity"])  # not their reel

    def test_like_delete_and_rules(self):
        rid = self.upload(self.m_a1).json()["id"]
        with fake_ffmpeg():
            reel_video.process_pending()
        like = self.client_for(self.m_a2).put(f"/api/reels/{rid}/like/")
        self.assertEqual(like.status_code, 204)
        self.client_for(self.m_a2).put(f"/api/reels/{rid}/like/")  # twice is still one like
        row = self.client_for(self.m_a2).get("/api/reels/").json()["results"][0]
        self.assertEqual((row["like_count"], row["liked"]), (1, True))
        self.assertEqual(self.client_for(self.m_a2).delete(f"/api/reels/{rid}/").status_code, 404)
        self.assertEqual(self.client_for(self.m_a1).delete(f"/api/reels/{rid}/").status_code, 204)
        self.assertEqual(self.ids(self.m_a2), [])
        pending = self.member("+233241000097", self.a1, "pending")
        self.assertEqual(self.upload(pending).status_code, 403)

    def test_friend_reel_waits_for_review_and_can_be_reported(self):
        rid = self.upload(self.friend).json()["id"]
        with fake_ffmpeg():
            reel_video.process_pending()
        self.assertEqual(self.ids(self.m_a1), [])
        queue = self.client_for(self.moderator).get("/api/moderation/queue/").json()
        self.assertEqual([r["id"] for r in queue["pending_reels"]], [rid])
        self.client_for(self.moderator).post(f"/api/moderation/reel/{rid}/", {"action": "approve"}, format="json")
        self.assertEqual(self.ids(self.m_a1), [rid])
        rep = self.client_for(self.m_a1).post("/api/reports/", {"target_type": "reel", "target_id": rid, "reason": "spam"}, format="json")
        self.assertEqual(rep.status_code, 201)
        queue = self.client_for(self.moderator).get("/api/moderation/queue/").json()
        self.assertEqual([x["target"]["id"] for x in queue["reports"]], [rid])


@override_settings(MEDIA_ROOT=MEDIA)
class ReelCommentTests(FeedFixture):
    def setUp(self):
        super().setUp()
        self.rid = self.client_for(self.m_a1).post("/api/reels/", {"upload": clip(), "text": "x"}).json()["id"]
        with fake_ffmpeg():
            reel_video.process_pending()

    def comment(self, user, text="Amazing!"):
        return self.client_for(user).post(f"/api/reels/{self.rid}/comments/", {"text": text}, format="json")

    def test_comment_list_count_notify_delete(self):
        from notifications.models import Notification

        cid = self.comment(self.m_a2).json()["id"]
        self.assertEqual(self.comment(self.m_a2, "   ").status_code, 400)
        self.assertEqual([c["text"] for c in self.client_for(self.m_b1).get(f"/api/reels/{self.rid}/comments/").json()], ["Amazing!"])
        self.assertEqual(self.client_for(self.m_b1).get("/api/reels/").json()["results"][0]["comment_count"], 1)
        self.assertTrue(Notification.objects.filter(user=self.m_a1, title__contains="commented on your reel").exists())
        self.assertEqual(self.client_for(self.m_b1).delete(f"/api/reels/comments/{cid}/").status_code, 404)
        self.assertEqual(self.client_for(self.m_a2).delete(f"/api/reels/comments/{cid}/").status_code, 204)
        self.assertEqual(self.client_for(self.m_b1).get(f"/api/reels/{self.rid}/comments/").json(), [])

    def test_report_and_hide_comment(self):
        cid = self.comment(self.m_a2).json()["id"]
        r = self.client_for(self.m_b1).post("/api/reports/", {"target_type": "reel_cmt", "target_id": cid, "reason": "harassment"}, format="json")
        self.assertEqual(r.status_code, 201)
        hide = self.client_for(self.moderator).post(f"/api/moderation/reel_cmt/{cid}/", {"action": "hide", "reason": "unkind"}, format="json")
        self.assertEqual(hide.status_code, 200)
        self.assertEqual(self.client_for(self.m_b1).get(f"/api/reels/{self.rid}/comments/").json(), [])
        pending = self.member("+233241000096", self.a1, "pending")
        self.assertEqual(self.comment(pending).status_code, 403)

    def test_replies_and_comment_likes(self):
        from notifications.models import Notification

        top = self.comment(self.m_a2, "First!").json()["id"]
        reply = self.client_for(self.m_b1).post(f"/api/reels/{self.rid}/comments/", {"text": "Agreed", "parent": top}, format="json").json()
        self.assertEqual(reply["parent"], top)
        # a reply to a reply hangs off the same top-level comment
        deep = self.client_for(self.m_a1).post(f"/api/reels/{self.rid}/comments/", {"text": "Thanks", "parent": reply["id"]}, format="json").json()
        self.assertEqual(deep["parent"], top)
        self.assertTrue(Notification.objects.filter(user=self.m_a2, title__contains="replied to your comment").exists())
        bad = self.client_for(self.m_b1).post(f"/api/reels/{self.rid}/comments/", {"text": "x", "parent": "00000000-0000-0000-0000-000000000000"}, format="json")
        self.assertEqual(bad.status_code, 400)

        self.assertEqual(self.client_for(self.m_b1).put(f"/api/reels/comments/{top}/like/").status_code, 204)
        self.client_for(self.m_b1).put(f"/api/reels/comments/{top}/like/")
        rows = {c["id"]: c for c in self.client_for(self.m_b1).get(f"/api/reels/{self.rid}/comments/").json()}
        self.assertEqual((rows[top]["like_count"], rows[top]["liked"], len(rows)), (1, True, 3))
        self.client_for(self.m_b1).delete(f"/api/reels/comments/{top}/like/")
        self.assertEqual(self.client_for(self.m_b1).get(f"/api/reels/{self.rid}/comments/").json()[0]["like_count"], 0)
        # deleting the top comment hides its replies too
        self.client_for(self.m_a2).delete(f"/api/reels/comments/{top}/")
        self.assertEqual(self.client_for(self.m_b1).get(f"/api/reels/{self.rid}/comments/").json(), [])
        self.assertEqual(self.client_for(self.m_b1).get("/api/reels/").json()["results"][0]["comment_count"], 0)
