import shutil
import tempfile
from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image

from accounts.models import RoleAssignment, User
from events.models import CheckIn, Event, Registration
from events.tests import EventFixture
from moderation.models import AuditLog, Report

from .models import Comment, Post, Reaction

Role, Scope = RoleAssignment.Role, RoleAssignment.Scope
GP = Post.Feed.GATHERING_PLACE


def jpeg(name="p.jpg"):
    buf = BytesIO()
    Image.new("RGB", (300, 200), "orange").save(buf, "JPEG")
    return SimpleUploadedFile(name, buf.getvalue(), content_type="image/jpeg")


class FeedFixture(EventFixture):
    def setUp(self):
        super().setUp()
        self.moderator = self.leader("+233200000020", Role.MODERATOR, Scope.GATHERING_PLACE, self.gp.id)
        self.moderator_b = self.leader("+233200000021", Role.MODERATOR, Scope.STAKE, self.stake_b.id)
        for u in (self.moderator, self.moderator_b):
            u.membership_type = "member"
            u.save()

    def post(self, user, feed=GP, feed_id=None, **kw):
        data = {"feed_type": feed, "feed_id": str(feed_id or self.gp.id), "text": "Hello YSA"}
        data.update(kw)
        return self.client_for(user).post("/api/posts/", data, format="json")

    def feed(self, user, query=""):
        return self.client_for(user).get(f"/api/posts/{query}")


class FeedTests(FeedFixture):
    def test_posting_rules(self):
        self.assertEqual(self.post(self.m_a1).json()["status"], "visible")
        self.assertEqual(self.post(self.m_a1, Post.Feed.WARD, self.a1.id).status_code, 201)
        self.assertEqual(self.post(self.m_a1, Post.Feed.STAKE, self.stake_a.id).status_code, 201)
        self.assertEqual(self.post(self.m_a1, Post.Feed.WARD, self.a2.id).status_code, 403)
        self.assertEqual(self.post(self.stake_leader, Post.Feed.WARD, self.a2.id).status_code, 201)  # leader scope
        for status_ in (User.Status.PENDING, User.Status.SUSPENDED):
            u = self.member(f"+23324100001{len(status_)}", self.a1, status_)
            self.assertEqual(self.post(u).status_code, 403, status_)
        self.assertEqual(self.post(self.m_a1, text="  ").status_code, 400)
        self.assertEqual(self.post(self.m_a1, text="x" * 2001).status_code, 400)

    def test_reading_rules(self):
        self.post(self.m_a1, Post.Feed.WARD, self.a1.id, text="ward only")
        self.post(self.m_a1, text="everyone")
        self.assertEqual([p["text"] for p in self.feed(self.friend).json()["results"]], ["everyone"])  # default: home GP
        self.assertEqual(self.feed(self.m_a1, f"?feed_type=ward&feed_id={self.a1.id}").json()["results"][0]["text"], "ward only")
        self.assertEqual(self.feed(self.m_a2, f"?feed_type=ward&feed_id={self.a1.id}").status_code, 403)
        self.assertEqual(self.feed(self.friend, f"?feed_type=ward&feed_id={self.a1.id}").status_code, 403)
        pending = self.member("+233241000099", self.a1, User.Status.PENDING)
        self.assertEqual(self.feed(pending, f"?feed_type=ward&feed_id={self.a1.id}").status_code, 403)
        self.assertEqual(len(self.feed(pending).json()["results"]), 1)
        self.assertEqual(self.feed(self.m_a1, "?feed_id=nope").status_code, 400)

    def test_friend_posts_need_review_until_they_attend(self):
        r = self.post(self.friend, text="first post")
        self.assertEqual(r.json()["status"], "pending_review")
        self.assertEqual(self.feed(self.m_a1).json()["results"], [])
        self.assertEqual([p["text"] for p in self.feed(self.friend).json()["results"]], ["first post"])
        e = self.event()
        reg = Registration.objects.create(event=e, user=self.friend, status="confirmed")
        CheckIn.objects.create(registration=reg, event=e, user=self.friend, checked_in_at=e.starts_at, method="manual")
        self.assertEqual(self.post(self.friend).json()["status"], "visible")

    def test_images(self):
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, ignore_errors=True)
        c = self.client_for(self.m_a1)
        with override_settings(MEDIA_ROOT=media):
            data = {"feed_type": GP, "feed_id": str(self.gp.id), "upload_images": [jpeg(), jpeg()]}
            r = c.post("/api/posts/", data, format="multipart")
            self.assertEqual(r.status_code, 201, r.content)
            self.assertEqual([(i["width"], i["height"]) for i in r.json()["images"]], [(300, 200)] * 2)
            data["upload_images"] = [jpeg() for _ in range(5)]
            self.assertEqual(c.post("/api/posts/", data, format="multipart").status_code, 400)

    def test_incoming_reports_newest_post_like_or_comment(self):
        pid = self.post(self.m_a1).json()["id"]
        latest = lambda u: self.client_for(u).get("/api/calls/incoming/").json()["latest_post_activity"]
        self.client_for(self.m_a1).put(f"/api/posts/{pid}/reaction/", {"type": "love"}, format="json")  # mine: not counted
        self.assertIsNone(latest(self.m_a1))
        self.client_for(self.m_a2).put(f"/api/posts/{pid}/reaction/", {"type": "pray"}, format="json")
        self.assertTrue(latest(self.m_a1).startswith("Reaction:"))
        self.client_for(self.m_a2).post(f"/api/posts/{pid}/comments/", {"text": "Amen"}, format="json")
        self.assertTrue(latest(self.m_a1).startswith("Comment:"))
        self.assertIsNone(latest(self.m_a2))  # not their post

    def test_comments_reactions_and_delete(self):
        pid = self.post(self.m_a1).json()["id"]
        c2 = self.client_for(self.m_a2)
        self.assertEqual(c2.post(f"/api/posts/{pid}/comments/", {"text": "Amen"}, format="json").status_code, 201)
        self.assertEqual(c2.post(f"/api/posts/{pid}/comments/", {"text": " "}, format="json").status_code, 400)
        self.assertEqual(c2.put(f"/api/posts/{pid}/reaction/", {"type": "pray"}, format="json").status_code, 200)
        self.assertEqual(c2.put(f"/api/posts/{pid}/reaction/", {"type": "love"}, format="json").status_code, 200)
        self.client_for(self.friend).put(f"/api/posts/{pid}/reaction/", {"type": "love"}, format="json")
        row = self.feed(self.m_a2).json()["results"][0]
        self.assertEqual((row["comment_count"], row["reactions"]["love"], row["reactions"]["pray"], row["my_reaction"]), (1, 2, 0, "love"))
        self.assertEqual(Reaction.objects.count(), 2)
        c2.delete(f"/api/posts/{pid}/reaction/")
        self.assertIsNone(self.feed(self.m_a2).json()["results"][0]["my_reaction"])
        # Facebook-style set: every new type is accepted and counted; Angry is deliberately not offered.
        for t in ("care", "haha", "wow", "sad"):
            self.assertEqual(c2.put(f"/api/posts/{pid}/reaction/", {"type": t}, format="json").status_code, 200)
            self.assertEqual(self.feed(self.m_a2).json()["results"][0]["reactions"][t], 1)
        self.assertEqual(c2.put(f"/api/posts/{pid}/reaction/", {"type": "angry"}, format="json").status_code, 400)
        c2.delete(f"/api/posts/{pid}/reaction/")
        comment = Comment.objects.get()
        self.assertEqual(self.client_for(self.m_a1).delete(f"/api/comments/{comment.id}/").status_code, 404)  # not author
        self.assertEqual(c2.delete(f"/api/comments/{comment.id}/").status_code, 204)
        self.assertEqual(self.feed(self.m_a2).json()["results"][0]["comment_count"], 0)
        self.assertEqual(c2.delete(f"/api/posts/{pid}/").status_code, 403)
        self.assertEqual(self.client_for(self.m_a1).delete(f"/api/posts/{pid}/").status_code, 204)
        self.assertEqual(self.feed(self.m_a2).json()["results"], [])


class ModerationTests(FeedFixture):
    def report(self, user, target_type, target_id, reason="harassment"):
        return self.client_for(user).post("/api/reports/", {"target_type": target_type, "target_id": str(target_id), "reason": reason}, format="json")

    def queue(self, user):
        return self.client_for(user).get("/api/moderation/queue/").json()

    def act(self, user, target_type, target_id, action, reason="Breaks guideline 3"):
        return self.client_for(user).post(f"/api/moderation/{target_type}/{target_id}/", {"action": action, "reason": reason}, format="json")

    def test_report_reaches_the_right_moderators(self):
        pid = self.post(self.m_a1).json()["id"]
        self.assertEqual(self.report(self.m_a2, "post", pid).status_code, 201)
        self.assertEqual(self.report(self.m_a2, "post", pid).status_code, 201)  # repeat: no duplicate
        self.assertEqual(Report.objects.count(), 1)
        for mod in (self.moderator, self.gp_admin, self.stake_leader, self.national):
            self.assertEqual(len(self.queue(mod)["reports"]), 1, mod)
        for not_mod in (self.rep_a1, self.moderator_b, self.m_a1):
            self.assertEqual(self.queue(not_mod)["reports"], [], not_mod)
        ward_post = self.post(self.m_a1, Post.Feed.WARD, self.a1.id).json()["id"]
        self.assertEqual(self.report(self.m_a2, "post", ward_post).status_code, 404)  # can't see it

    def test_hide_closes_reports_and_restore(self):
        pid = self.post(self.m_a1).json()["id"]
        self.report(self.m_a2, "post", pid)
        self.report(self.friend, "post", pid, "spam")
        self.assertEqual(self.act(self.moderator, "post", pid, "hide", reason="").status_code, 400)
        self.assertEqual(self.act(self.moderator_b, "post", pid, "hide").status_code, 404)
        self.assertEqual(self.act(self.rep_a1, "post", pid, "hide").status_code, 404)
        r = self.act(self.moderator, "post", pid, "hide")
        self.assertEqual((r.json()["status"], r.json()["reports_closed"]), ("hidden", 2))
        self.assertEqual(self.feed(self.m_a2).json()["results"], [])
        self.assertEqual(self.queue(self.moderator)["reports"], [])
        self.assertTrue(AuditLog.objects.filter(action="post_hide", actor=self.moderator).exists())
        self.assertEqual(self.act(self.moderator, "post", pid, "hide").status_code, 409)
        self.assertEqual(self.act(self.moderator, "post", pid, "restore").json()["status"], "visible")
        self.assertEqual(self.client_for(self.moderator).post(f"/api/moderation/user/{pid}/", {"action": "hide"}, format="json").status_code, 404)

    def test_comment_report_and_dismiss(self):
        pid = self.post(self.m_a1).json()["id"]
        cid = self.client_for(self.m_a2).post(f"/api/posts/{pid}/comments/", {"text": "rude"}, format="json").json()["id"]
        self.report(self.m_a1, "comment", cid)
        rep = self.queue(self.gp_admin)["reports"][0]
        self.assertEqual(rep["target"]["text"], "rude")
        self.assertEqual(self.client_for(self.moderator_b).post(f"/api/moderation/reports/{rep['id']}/dismiss/").status_code, 404)
        r = self.client_for(self.gp_admin).post(f"/api/moderation/reports/{rep['id']}/dismiss/", {"outcome": "Banter"}, format="json")
        self.assertEqual(r.json()["status"], "dismissed")
        self.assertEqual(self.act(self.gp_admin, "comment", cid, "hide").json()["status"], "hidden")
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/posts/{pid}/comments/").json()["results"], [])

    def test_approve_pending_friend_post(self):
        pid = self.post(self.friend).json()["id"]
        self.assertEqual([p["id"] for p in self.queue(self.moderator)["pending_posts"]], [pid])
        self.assertEqual(self.client_for(self.m_a1).post(f"/api/posts/{pid}/comments/", {"text": "hi"}, format="json").status_code, 404)
        self.assertEqual(self.act(self.moderator, "post", pid, "approve", reason="").json()["status"], "visible")
        self.assertEqual(len(self.feed(self.m_a1).json()["results"]), 1)
        self.assertEqual(self.queue(self.moderator)["pending_posts"], [])

    def test_stake_moderation_covers_ward_feeds(self):
        pid = self.post(self.m_a1, Post.Feed.WARD, self.a1.id).json()["id"]
        self.assertEqual(self.act(self.stake_leader, "post", pid, "hide").status_code, 200)
        self.assertEqual(self.act(self.gp_admin, "post", pid, "restore").status_code, 404)  # GP admin: GP feeds only


class CommentPreviewTests(FeedFixture):
    def test_feed_includes_two_latest_comments_oldest_first(self):
        from .models import Comment
        post = Post.objects.create(author=self.m_a1, feed_type="gathering_place", feed_id=self.gp.id, text="Hello")
        for t in ("first", "second", "third"):
            Comment.objects.create(post=post, author=self.m_a2, text=t)
        Comment.objects.create(post=post, author=self.m_a2, text="hidden", status="hidden")
        row = self.client_for(self.m_a1).get(f"/api/posts/?feed_type=gathering_place&feed_id={self.gp.id}").json()["results"][0]
        self.assertEqual([c["text"] for c in row["latest_comments"]], ["second", "third"])


class BirthdayTests(EventFixture):
    def setUp(self):
        super().setUp()
        from datetime import date

        from django.utils import timezone

        from org.models import GatheringPlace

        today = timezone.localdate()
        self.bday = date(today.year - 25, today.month, min(today.day, 28))
        self.today = today
        for u, name in ((self.m_a1, "Ama"), (self.m_a2, "Esi")):
            u.first_name = name
            u.save(update_fields=["first_name"])
        self.m_a1.date_of_birth = self.bday if today.day <= 28 else today.replace(year=today.year - 25)
        self.m_a1.save(update_fields=["date_of_birth"])
        self.elsewhere = GatheringPlace.objects.create(name="Kumasi")

    def test_opt_in_wish_once_and_notify(self):
        from notifications.models import Notification

        ama, esi = self.client_for(self.m_a1), self.client_for(self.m_a2)
        self.assertEqual(esi.get("/api/birthdays/").json()["today"], [])  # not opted in: nobody sees it
        self.assertEqual(esi.post(f"/api/birthdays/{self.m_a1.id}/wish/").status_code, 404)
        ama.patch("/api/me/", {"celebrate_birthday": True}, format="json")
        today = esi.get("/api/birthdays/").json()["today"]
        self.assertEqual([(p["name"], p["wished"]) for p in today], [("Ama", False)])
        self.assertNotIn("date_of_birth", str(today))
        self.assertEqual(esi.post(f"/api/birthdays/{self.m_a1.id}/wish/").status_code, 201)
        self.assertEqual(esi.post(f"/api/birthdays/{self.m_a1.id}/wish/").status_code, 200)  # again: no second notification
        self.assertEqual(Notification.objects.filter(user=self.m_a1, type="birthday").count(), 1)
        self.assertTrue(esi.get("/api/birthdays/").json()["today"][0]["wished"])
        self.assertEqual(ama.get("/api/birthdays/").json()["mine"], {"wishes": ["Esi"]})
        self.assertIsNone(esi.get("/api/birthdays/").json()["mine"])

    def test_only_same_gathering_place_and_not_blocked(self):
        from messaging.models import Block

        self.m_a1.celebrate_birthday = True
        self.m_a1.save(update_fields=["celebrate_birthday"])
        self.m_b1.home_gathering_place = self.elsewhere
        self.m_b1.save(update_fields=["home_gathering_place"])
        self.assertEqual(self.client_for(self.m_b1).get("/api/birthdays/").json()["today"], [])
        self.assertEqual(self.client_for(self.m_b1).post(f"/api/birthdays/{self.m_a1.id}/wish/").status_code, 404)
        Block.objects.create(blocker=self.m_a1, blocked=self.m_a2)
        self.assertEqual(self.client_for(self.m_a2).get("/api/birthdays/").json()["today"], [])


class CommentReplyLikeTests(FeedFixture):
    def test_replies_and_likes_on_post_comments(self):
        from notifications.models import Notification

        pid = self.post(self.m_a1).json()["id"]
        c = lambda u, **kw: self.client_for(u).post(f"/api/posts/{pid}/comments/", {"text": "Nice", **kw}, format="json")
        top = c(self.m_a2).json()["id"]
        reply = c(self.friend, parent=top).json()
        self.assertEqual(reply["parent"], top)
        self.assertEqual(c(self.m_a1, parent=reply["id"]).json()["parent"], top)  # one level deep
        self.assertTrue(Notification.objects.filter(user=self.m_a2, title__contains="replied to your comment").exists())
        self.assertEqual(c(self.m_a1, parent=str(Post.objects.get(pk=pid).pk)).status_code, 400)  # not a comment

        self.assertEqual(self.client_for(self.friend).put(f"/api/comments/{top}/like/").status_code, 204)
        self.client_for(self.friend).put(f"/api/comments/{top}/like/")
        rows = {r["id"]: r for r in self.client_for(self.friend).get(f"/api/posts/{pid}/comments/").json()["results"]}
        self.assertEqual((rows[top]["like_count"], rows[top]["liked"], len(rows)), (1, True, 3))
        preview = self.feed(self.friend).json()["results"][0]
        self.assertEqual(([x["id"] for x in preview["latest_comments"]], preview["comment_count"]), ([top], 3))

        self.client_for(self.m_a2).delete(f"/api/comments/{top}/")
        self.assertEqual(self.client_for(self.friend).get(f"/api/posts/{pid}/comments/").json()["results"], [])
        self.assertEqual(self.feed(self.friend).json()["results"][0]["comment_count"], 0)
