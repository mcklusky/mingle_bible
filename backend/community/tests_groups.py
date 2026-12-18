from accounts.models import User
from moderation.models import AuditLog

from .models import Group, GroupMembership, Post
from .tests import GP, FeedFixture

G = Post.Feed.GROUP


class GroupFixture(FeedFixture):
    def make_group(self, user=None, name="Choir"):
        r = self.client_for(user or self.gp_admin).post("/api/groups/", {"gathering_place": str(self.gp.id), "name": name}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        return Group.objects.get(pk=r.json()["id"])

    def join(self, user, group):
        return self.client_for(user).post(f"/api/groups/{group.id}/join/")


class GroupTests(GroupFixture):
    def test_who_can_create(self):
        g = self.make_group()
        self.assertEqual(GroupMembership.objects.get(group=g).role, "admin")
        self.make_group(self.stake_leader, "Football")  # place serves their stake
        self.make_group(self.national, "Mission Prep")
        for u in (self.rep_a1, self.m_a1, self.moderator_b):
            r = self.client_for(u).post("/api/groups/", {"gathering_place": str(self.gp.id), "name": "Tech"}, format="json")
            self.assertEqual(r.status_code, 403, u)
        r = self.client_for(self.gp_admin).post("/api/groups/", {"gathering_place": str(self.gp.id), "name": " choir "}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertTrue(AuditLog.objects.filter(action="group_created").exists())

    def test_join_leave_and_list(self):
        g = self.make_group()
        self.assertEqual(self.join(self.m_a1, g).json()["my_role"], "member")
        self.assertEqual(self.join(self.m_a1, g).json()["member_count"], 2)  # idempotent
        self.assertEqual(self.join(self.friend, g).status_code, 200)
        self.assertEqual(self.join(self.member("+233241000050", self.a1, User.Status.PENDING), g).status_code, 403)
        names = [x["name"] for x in self.client_for(self.m_a2).get("/api/groups/").json()]
        self.assertEqual(names, ["Choir"])
        self.assertEqual(self.client_for(self.m_a2).get("/api/groups/?mine=1").json(), [])
        self.assertEqual(self.client_for(self.m_a1).post(f"/api/groups/{g.id}/leave/").status_code, 204)
        self.assertFalse(GroupMembership.objects.filter(group=g, user=self.m_a1).exists())

    def test_group_feed_is_for_members(self):
        g = self.make_group()
        url = f"?feed_type=group&feed_id={g.id}"
        self.assertEqual(self.post(self.m_a1, G, g.id).status_code, 403)
        self.assertEqual(self.feed(self.m_a1, url).status_code, 403)
        self.join(self.m_a1, g)
        pid = self.post(self.m_a1, G, g.id, text="practice at 5").json()["id"]
        self.assertEqual(self.feed(self.m_a1, url).json()["results"][0]["text"], "practice at 5")
        self.assertNotIn(pid, [p["id"] for p in self.feed(self.m_a1).json()["results"]])  # not in GP feed
        self.assertEqual(self.feed(self.moderator, url).status_code, 200)  # GP moderators can read
        self.assertEqual(self.feed(self.moderator_b, url).status_code, 403)
        self.assertEqual(self.client_for(self.moderator).post(f"/api/moderation/post/{pid}/", {"action": "hide", "reason": "x"}, format="json").status_code, 200)

    def test_group_admin_powers(self):
        g = self.make_group()
        self.join(self.m_a1, g)
        self.join(self.m_a2, g)
        c1, c2 = self.client_for(self.m_a1), self.client_for(self.m_a2)
        self.assertEqual(c1.patch(f"/api/groups/{g.id}/", {"name": "Choir!"}, format="json").status_code, 404)
        r = self.client_for(self.gp_admin).post(f"/api/groups/{g.id}/members/{self.m_a1.id}/", {"role": "admin"}, format="json")
        self.assertEqual(r.json()["role"], "admin")
        self.assertEqual(c1.patch(f"/api/groups/{g.id}/", {"description": "We sing"}, format="json").json()["description"], "We sing")
        self.assertEqual(c1.patch(f"/api/groups/{g.id}/", {"gathering_place": str(self.gp.id)}, format="json").status_code, 200)
        self.assertEqual(self.post(self.m_a1, G, g.id, is_announcement=True).status_code, 201)
        self.assertEqual(self.post(self.m_a2, G, g.id, is_announcement=True).status_code, 403)
        self.assertEqual(len(c2.get(f"/api/groups/{g.id}/members/").json()), 3)
        self.assertEqual(self.client_for(self.friend).get(f"/api/groups/{g.id}/members/").status_code, 403)
        self.assertEqual(c2.delete(f"/api/groups/{g.id}/members/{self.m_a1.id}/").status_code, 404)
        self.assertEqual(c1.delete(f"/api/groups/{g.id}/members/{self.m_a2.id}/").status_code, 204)
        self.assertEqual(self.post(self.m_a2, G, g.id).status_code, 403)

    def test_archive(self):
        g = self.make_group()
        self.join(self.m_a1, g)
        self.assertEqual(self.client_for(self.gp_admin).patch(f"/api/groups/{g.id}/", {"is_active": False}, format="json").status_code, 200)
        self.assertEqual(self.client_for(self.m_a2).get("/api/groups/").json(), [])
        self.assertEqual(self.join(self.m_a2, g).status_code, 404)
        self.assertEqual(self.post(self.m_a1, G, g.id).status_code, 403)
        self.assertEqual(self.client_for(self.m_a1).post(f"/api/groups/{g.id}/leave/").status_code, 204)


class GroupLikeTests(GroupFixture):
    def test_members_like_group_posts(self):
        g = self.make_group()
        self.join(self.m_a1, g)
        self.join(self.m_a2, g)
        pid = self.post(self.m_a1, G, g.id, text="Practice at 5").json()["id"]
        r = self.client_for(self.m_a2).put(f"/api/posts/{pid}/reaction/", {"type": "like"}, format="json")
        self.assertEqual(r.status_code, 200)
        row = self.feed(self.m_a1, f"?feed_type=group&feed_id={g.id}").json()["results"][0]
        self.assertEqual(row["reactions"]["like"], 1)
        # someone outside the group can't see the post, so can't like it
        self.assertEqual(self.client_for(self.m_b1).put(f"/api/posts/{pid}/reaction/", {"type": "like"}, format="json").status_code, 404)
        self.client_for(self.m_a2).delete(f"/api/posts/{pid}/reaction/")
        self.assertEqual(self.feed(self.m_a1, f"?feed_type=group&feed_id={g.id}").json()["results"][0]["reactions"]["like"], 0)


class GroupCommentLikeTests(GroupFixture):
    def test_members_like_comments_on_group_posts(self):
        g = self.make_group()
        self.join(self.m_a1, g)
        self.join(self.m_a2, g)
        pid = self.post(self.m_a1, G, g.id, text="Practice at 5").json()["id"]
        cid = self.client_for(self.m_a2).post(f"/api/posts/{pid}/comments/", {"text": "I'll be there"}, format="json").json()["id"]
        self.assertEqual(self.client_for(self.m_a1).put(f"/api/comments/{cid}/like/").status_code, 204)
        row = self.client_for(self.m_a1).get(f"/api/posts/{pid}/comments/").json()["results"][0]
        self.assertEqual((row["like_count"], row["liked"]), (1, True))
        self.assertEqual(self.client_for(self.m_b1).put(f"/api/comments/{cid}/like/").status_code, 404)  # not in the group

    def test_members_reply_to_comments_on_group_posts(self):
        from notifications.models import Notification

        g = self.make_group()
        self.join(self.m_a1, g)
        self.join(self.m_a2, g)
        pid = self.post(self.m_a1, G, g.id, text="Practice at 5").json()["id"]
        url = f"/api/posts/{pid}/comments/"
        cid = self.client_for(self.m_a2).post(url, {"text": "Can I bring a friend?"}, format="json").json()["id"]
        reply = self.client_for(self.m_a1).post(url, {"text": "Yes, please do!", "parent": cid}, format="json")
        self.assertEqual((reply.status_code, reply.json()["parent"]), (201, cid))
        self.assertTrue(Notification.objects.filter(user=self.m_a2, title__contains="replied to your comment").exists())
        self.assertEqual(self.client_for(self.m_b1).post(url, {"text": "hi", "parent": cid}, format="json").status_code, 404)  # not in the group


class AnnouncementTests(GroupFixture):
    def test_who_can_announce(self):
        r = self.post(self.gp_admin, is_announcement=True)
        self.assertEqual((r.status_code, r.json()["is_announcement"]), (201, True))
        self.assertTrue(AuditLog.objects.filter(action="announcement_posted").exists())
        self.assertEqual(self.post(self.m_a1, is_announcement=True).status_code, 403)
        self.assertEqual(self.post(self.rep_a1, Post.Feed.WARD, self.a1.id, is_announcement=True).status_code, 201)
        self.assertEqual(self.post(self.rep_a1, is_announcement=True).status_code, 403)  # ward rep: not the GP feed

    def test_pin(self):
        old = self.post(self.m_a1, text="old news").json()["id"]
        self.post(self.m_a1, text="newer")
        self.assertEqual(self.client_for(self.m_a1).post(f"/api/posts/{old}/pin/", {"pinned": True}, format="json").status_code, 404)
        self.assertEqual(self.client_for(self.rep_a1).post(f"/api/posts/{old}/pin/", {"pinned": True}, format="json").status_code, 404)
        self.assertTrue(self.client_for(self.gp_admin).post(f"/api/posts/{old}/pin/", {"pinned": True}, format="json").json()["is_pinned"])
        body = self.feed(self.m_a2).json()
        self.assertEqual(([p["text"] for p in body["pinned"]], [p["text"] for p in body["results"]]), (["old news"], ["newer"]))
        self.client_for(self.gp_admin).post(f"/api/posts/{old}/pin/", {"pinned": False}, format="json")
        self.assertEqual(self.feed(self.m_a2).json()["pinned"], [])
        self.assertEqual(AuditLog.objects.filter(action__in=["post_pinned", "post_unpinned"]).count(), 2)

    def test_friend_announcement_flag_ignored_for_review(self):
        self.assertEqual(self.post(self.friend, GP, is_announcement=True).status_code, 403)


class PrivateGroupTests(GroupFixture):
    def test_join_request_needs_admin_approval(self):
        g = self.make_group()
        Group.objects.filter(pk=g.pk).update(is_private=True)
        self.assertEqual(self.join(self.m_a1, g).status_code, 202)
        self.assertFalse(GroupMembership.objects.filter(group=g, user=self.m_a1).exists())
        self.assertEqual(self.client_for(self.m_a2).get(f"/api/groups/{g.id}/join-requests/").status_code, 404)
        admin = self.client_for(self.gp_admin)
        reqs = admin.get(f"/api/groups/{g.id}/join-requests/").json()
        self.assertEqual(len(reqs), 1)
        r = admin.post(f"/api/groups/{g.id}/join-requests/", {"id": reqs[0]["id"], "approve": True}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(GroupMembership.objects.filter(group=g, user=self.m_a1).exists())
        self.assertEqual(admin.get(f"/api/groups/{g.id}/join-requests/").json(), [])


class GroupCallTests(GroupFixture):
    SDP = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n"

    def test_start_pushes_members_at_once(self):
        import json
        import threading
        from unittest import mock

        from django.test import override_settings

        from notifications.models import Notification, PushSubscription

        g = self.make_group()
        for u in (self.m_a1, self.m_a2):
            self.join(u, g)
        PushSubscription.objects.create(user=self.m_a2, endpoint="https://push.example/x", keys={"p256dh": "k", "auth": "a"})
        with override_settings(VAPID_PRIVATE_KEY="key"), mock.patch("pywebpush.webpush") as webpush:
            self.client_for(self.m_a1).post(f"/api/groups/{g.id}/call/", {}, format="json")
            for t in threading.enumerate():
                if t.name == "push":
                    t.join(5)
        sent = json.loads(webpush.call_args.kwargs["data"])
        self.assertEqual((sent["ring"], sent["link"]), (True, f"/groups/{g.id}"))
        self.assertTrue(sent["tag"].startswith("gcall-"))
        # Already pushed, so notify_tick won't send it a second time.
        n = Notification.objects.get(user=self.m_a2, title__contains="started a voice call")
        self.assertIsNotNone(n.delivered_at)

    def test_ended_alert_replaces_started_alert(self):
        import json
        import threading
        from unittest import mock

        from django.test import override_settings

        from notifications.models import PushSubscription

        g = self.make_group()  # gp_admin is in the group but never joins the call
        for u in (self.m_a1, self.m_a2):
            self.join(u, g)
        for u, e in ((self.m_a2, "https://push.example/joined"), (self.gp_admin, "https://push.example/away")):
            PushSubscription.objects.create(user=u, endpoint=e, keys={"p256dh": "k", "auth": "a"})

        def wait():
            for t in threading.enumerate():
                if t.name == "push":
                    t.join(5)

        with override_settings(VAPID_PRIVATE_KEY="key"), mock.patch("pywebpush.webpush") as webpush:
            cid = self.client_for(self.m_a1).post(f"/api/groups/{g.id}/call/", {"video": True}, format="json").json()["id"]
            self.client_for(self.m_a2).post(f"/api/groups/{g.id}/call/", {}, format="json")
            wait()
            webpush.reset_mock()
            for u in (self.m_a1, self.m_a2):
                self.client_for(u).post(f"/api/group-calls/{cid}/leave/")
            self.client_for(self.m_a1).get(f"/api/groups/{g.id}/call/")  # a later look must not send it again
            wait()
        sent = [(c.kwargs["subscription_info"]["endpoint"], json.loads(c.kwargs["data"])) for c in webpush.call_args_list]
        self.assertEqual([e for e, _ in sent], ["https://push.example/away"])
        self.assertEqual((sent[0][1]["tag"], sent[0][1].get("quiet")), (f"gcall-{cid}", None))  # buzzes again
        self.assertEqual(sent[0][1]["title"], "Missed video call in Choir")
        # In the Notifications list too, for the member who missed it only.
        from notifications.models import Notification
        missed = Notification.objects.filter(title="Missed video call in Choir")
        self.assertEqual(list(missed.values_list("user", flat=True)), [self.gp_admin.pk])
        self.assertIsNotNone(missed.get().delivered_at)

    def test_new_group_call_rings_in_the_app(self):
        g = self.make_group()
        for u in (self.m_a1, self.m_a2):
            self.join(u, g)
        inc = lambda u: self.client_for(u).get("/api/calls/incoming/").json()["group_call"]
        self.assertIsNone(inc(self.m_a2))
        cid = self.client_for(self.m_a1).post(f"/api/groups/{g.id}/call/", {"video": True}, format="json").json()["id"]
        ring = inc(self.m_a2)
        self.assertEqual((ring["id"], ring["video"], ring["group"]["name"], ring["started_by"]["id"]), (cid, True, "Choir", str(self.m_a1.id)))
        self.assertIsNone(inc(self.m_a1))  # not for the person who started it
        self.assertIsNone(inc(self.m_b1))  # not in the group
        self.client_for(self.m_a2).post(f"/api/groups/{g.id}/call/", {}, format="json")
        self.assertIsNone(inc(self.m_a2))  # stops once they join

    def test_start_join_signal_leave(self):
        from datetime import timedelta

        from django.utils import timezone

        from messaging.models import GroupCall, GroupCallMember
        from notifications.models import Notification

        g = self.make_group()
        for u in (self.m_a1, self.m_a2):
            self.join(u, g)
        url = f"/api/groups/{g.id}/call/"
        # Not a member: can't see or start the call.
        self.assertEqual(self.client_for(self.m_b1).get(url).status_code, 404)
        r = self.client_for(self.m_a1).post(url, {"video": True}, format="json")
        self.assertEqual((r.status_code, r.json()["others"], r.json()["video"]), (201, [], True))
        cid = r.json()["id"]
        self.assertTrue(Notification.objects.filter(user=self.m_a2, title__contains="started a video call").exists())
        # The second person joins and is told who to call; they send an offer, the first person picks it up.
        r = self.client_for(self.m_a2).post(url, {}, format="json")
        self.assertEqual(([p["id"] for p in r.json()["others"]], r.json()["id"]), ([str(self.m_a1.id)], cid))
        sig = f"/api/group-calls/{cid}/signal/"
        self.assertEqual(self.client_for(self.m_a2).post(sig, {"to": str(self.m_a1.id), "kind": "offer", "sdp": self.SDP}, format="json").status_code, 201)
        self.assertEqual(self.client_for(self.m_a2).post(sig, {"to": str(self.m_a1.id), "kind": "offer", "sdp": "<x>"}, format="json").status_code, 400)
        poll = self.client_for(self.m_a1).get(f"/api/group-calls/{cid}/poll/").json()
        self.assertEqual((len(poll["people"]), poll["signals"][0]["from"], poll["signals"][0]["kind"]), (2, str(self.m_a2.id), "offer"))
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/group-calls/{cid}/poll/").json()["signals"], [])  # delivered once
        # Someone whose phone stopped polling drops out; the last to leave ends the call.
        GroupCallMember.objects.filter(user=self.m_a2).update(last_seen=timezone.now() - timedelta(minutes=1))
        self.assertEqual(len(self.client_for(self.m_a1).get(url).json()["call"]["people"]), 1)
        self.client_for(self.m_a1).post(f"/api/group-calls/{cid}/leave/")
        self.assertIsNone(self.client_for(self.m_a1).get(url).json()["call"])
        self.assertIsNotNone(GroupCall.objects.get(pk=cid).ended_at)

    def test_call_is_capped(self):
        from messaging.models import GroupCall, GroupCallMember

        g = self.make_group()
        self.join(self.m_a1, g)
        cid = self.client_for(self.m_a1).post(f"/api/groups/{g.id}/call/", {}, format="json").json()["id"]
        from django.utils import timezone
        call = GroupCall.objects.get(pk=cid)
        for u in (self.m_a2, self.rep_a1, self.stake_leader, self.national, self.moderator_b):
            GroupCallMember.objects.create(call=call, user=u, last_seen=timezone.now())
        r = self.client_for(self.gp_admin).post(f"/api/groups/{g.id}/call/", {}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("full", r.json()["detail"])

    def test_recording_notice(self):
        g = self.make_group()
        for u in (self.m_a1, self.m_a2):
            self.join(u, g)
        cid = self.client_for(self.m_a1).post(f"/api/groups/{g.id}/call/", {}, format="json").json()["id"]
        self.client_for(self.m_a2).post(f"/api/groups/{g.id}/call/", {}, format="json")
        rec, poll = f"/api/group-calls/{cid}/recording/", f"/api/group-calls/{cid}/poll/"
        self.assertEqual(self.client_for(self.m_a1).post(rec, {"on": True}, format="json").status_code, 204)
        self.assertEqual(self.client_for(self.m_a2).get(poll).json()["recording_by"]["id"], str(self.m_a1.id))
        self.assertEqual(self.client_for(self.m_a2).post(rec, {"on": True}, format="json").status_code, 400)
        # The recorder leaving clears the notice.
        self.client_for(self.m_a1).post(f"/api/group-calls/{cid}/leave/")
        self.assertIsNone(self.client_for(self.m_a2).get(poll).json()["recording_by"])
