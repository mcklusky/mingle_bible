from datetime import timedelta
from unittest import mock

from django.core.management import call_command
from django.test import override_settings
from pywebpush import WebPushException

from accounts.models import RoleAssignment, User
from community.models import Group, GroupMembership, Post
from community.tests import FeedFixture
from events.models import Event, Registration

from .models import EventReminder, Notification, PushSubscription
from .service import deliver_pending, notify, send_due_reminders

T = Notification.Type
Role, Scope = RoleAssignment.Role, RoleAssignment.Scope


def types_for(user):
    return sorted(Notification.objects.filter(user=user).values_list("type", flat=True))


class TriggerTests(FeedFixture):
    def test_member_approval(self):
        pending = self.member("+233241000070", self.a1, User.Status.PENDING)
        self.client_for(self.rep_a1).post(f"/api/approvals/{pending.id}/", {"decision": "approved"}, format="json")
        self.assertEqual(types_for(pending), [T.MEMBER_APPROVED])

    def test_registration_decisions_and_waitlist_promotion(self):
        e = self.event(capacity=1)
        self.client_for(self.m_a1).post(f"/api/events/{e.id}/register/")
        self.client_for(self.m_a2).post(f"/api/events/{e.id}/register/")
        self.assertEqual(types_for(self.m_a2), [])  # waitlisted by their own action: no notification
        self.client_for(self.m_a1).post(f"/api/events/{e.id}/unregister/")
        n = Notification.objects.get(user=self.m_a2)
        self.assertEqual((n.type, n.title, n.link), (T.REGISTRATION, f"You're in: {e.title}", f"/events/{e.id}"))
        e2 = self.event(requires_approval=True)
        self.client_for(self.m_b1).post(f"/api/events/{e2.id}/register/")
        reg = Registration.objects.get(event=e2, user=self.m_b1)
        self.client_for(self.gp_admin).post(f"/api/events/{e2.id}/registrations/{reg.id}/decision/", {"approve": False}, format="json")
        self.assertEqual(Notification.objects.get(user=self.m_b1).title, f"Registration declined: {e2.title}")

    def test_event_cancelled_reaches_active_registrants_with_sms(self):
        e = self.event()
        Registration.objects.create(event=e, user=self.m_a1, status="confirmed")
        Registration.objects.create(event=e, user=self.m_a2, status="cancelled")
        self.client_for(self.gp_admin).post(f"/api/events/{e.id}/cancel/")
        n = Notification.objects.get()
        self.assertEqual((n.user, n.type, n.sms_fallback), (self.m_a1, T.EVENT_CANCELLED, True))

    def test_announcement_audiences(self):
        self.post(self.gp_admin, is_announcement=True)
        gp_people = {self.m_a1, self.m_a2, self.m_b1, self.friend}
        self.assertEqual({n.user for n in Notification.objects.filter(type=T.ANNOUNCEMENT)}, gp_people)
        Notification.objects.all().delete()
        self.post(self.rep_a1, Post.Feed.WARD, self.a1.id, is_announcement=True)
        self.assertEqual({n.user for n in Notification.objects.all()}, {self.m_a1, self.stake_leader, self.gp_admin, self.national})
        Notification.objects.all().delete()
        g = Group.objects.create(gathering_place=self.gp, name="Choir")
        GroupMembership.objects.create(group=g, user=self.gp_admin, role="admin")
        GroupMembership.objects.create(group=g, user=self.friend)
        self.post(self.gp_admin, Post.Feed.GROUP, g.id, is_announcement=True)
        self.assertEqual([n.user for n in Notification.objects.all()], [self.friend])
        self.post(self.m_a1, text="not an announcement")
        self.assertEqual(Notification.objects.count(), 1)

    def test_comment_and_moderation_outcomes(self):
        pid = self.post(self.m_a1).json()["id"]
        self.client_for(self.m_a1).post(f"/api/posts/{pid}/comments/", {"text": "me"}, format="json")
        self.assertEqual(types_for(self.m_a1), [])  # own comment
        self.client_for(self.m_a2).post(f"/api/posts/{pid}/comments/", {"text": "nice"}, format="json")
        self.assertEqual(types_for(self.m_a1), [T.COMMENT])
        self.client_for(self.m_a2).post("/api/reports/", {"target_type": "post", "target_id": pid, "reason": "spam"}, format="json")
        self.client_for(self.moderator).post(f"/api/moderation/post/{pid}/", {"action": "hide", "reason": "Spam"}, format="json")
        self.assertEqual(types_for(self.m_a1), [T.COMMENT, T.CONTENT_HIDDEN])
        self.assertEqual(types_for(self.m_a2), [T.REPORT_OUTCOME])
        pid2 = self.post(self.m_a1).json()["id"]
        self.client_for(self.m_a2).post("/api/reports/", {"target_type": "post", "target_id": pid2, "reason": "spam"}, format="json")
        report_id = self.client_for(self.moderator).get("/api/moderation/queue/").json()["reports"][0]["id"]
        self.client_for(self.moderator).post(f"/api/moderation/reports/{report_id}/dismiss/")
        self.assertEqual(types_for(self.m_a2), [T.REPORT_OUTCOME, T.REPORT_OUTCOME])


class ApiTests(FeedFixture):
    def test_list_and_mark_read(self):
        notify([self.m_a1, self.m_a1, self.m_a2], T.ANNOUNCEMENT, "Hi")
        c = self.client_for(self.m_a1)
        body = c.get("/api/notifications/").json()
        self.assertEqual((len(body["results"]), body["unread"]), (2, 2))
        other = Notification.objects.get(user=self.m_a2).id
        r = c.post("/api/notifications/read/", {"ids": [body["results"][0]["id"], str(other)]}, format="json")
        self.assertEqual(r.json()["marked"], 1)  # someone else's id is ignored
        self.assertIsNone(Notification.objects.get(id=other).read_at)
        self.assertEqual(c.post("/api/notifications/read/", {"ids": ["nope"]}, format="json").status_code, 400)
        self.assertEqual(c.post("/api/notifications/read/", {}, format="json").status_code, 400)
        self.assertEqual(c.post("/api/notifications/read/", {"all": True}, format="json").json()["marked"], 1)
        self.assertEqual(c.get("/api/notifications/").json()["unread"], 0)

    @override_settings(VAPID_PUBLIC_KEY="pub")
    def test_push_subscription(self):
        sub = {"endpoint": "https://push.example.com/abc", "keys": {"p256dh": "k", "auth": "a"}}
        c1, c2 = self.client_for(self.m_a1), self.client_for(self.m_a2)
        self.assertEqual(c1.get("/api/notifications/push/").json()["public_key"], "pub")
        self.assertEqual(c1.post("/api/notifications/push/", sub, format="json").status_code, 201)
        self.assertEqual(c2.post("/api/notifications/push/", sub, format="json").status_code, 201)
        self.assertEqual(PushSubscription.objects.get().user, self.m_a2)  # same browser, new account
        bad = dict(sub, endpoint="http://push.example.com/x")
        self.assertEqual(c1.post("/api/notifications/push/", bad, format="json").status_code, 400)
        self.assertEqual(c1.post("/api/notifications/push/", dict(sub, keys={"p256dh": "k"}), format="json").status_code, 400)
        c1.delete("/api/notifications/push/", {"endpoint": sub["endpoint"]}, format="json")
        self.assertTrue(PushSubscription.objects.exists())  # not theirs
        c2.delete("/api/notifications/push/", {"endpoint": sub["endpoint"]}, format="json")
        self.assertFalse(PushSubscription.objects.exists())


class DeliveryTests(FeedFixture):
    def setUp(self):
        super().setUp()
        User.objects.filter(pk__in=[self.m_a1.pk, self.m_a2.pk]).update(sms_event_updates=True)  # SMS fallback is opt-in

    @mock.patch("notifications.service.send_sms", return_value=True)
    def test_no_sms_unless_opted_in(self, sms):
        User.objects.filter(pk=self.m_a1.pk).update(sms_event_updates=False)
        notify([self.m_a1], T.EVENT_REMINDER, "Reminder", sms_fallback=True)
        self.assertEqual(deliver_pending(), 1)
        sms.assert_not_called()

    def sub(self, user, endpoint="https://push.example.com/1"):
        return PushSubscription.objects.create(user=user, endpoint=endpoint, keys={"p256dh": "k", "auth": "a"})

    @mock.patch("notifications.service.send_sms", return_value=True)
    def test_without_push_only_sms_fallback_texts(self, sms):
        notify([self.m_a1], T.EVENT_REMINDER, "Reminder", sms_fallback=True)
        notify([self.m_a2], T.ANNOUNCEMENT, "News")
        self.assertEqual(deliver_pending(), 2)
        sms.assert_called_once()
        self.assertEqual(sms.call_args.args[0], self.m_a1.phone)
        self.assertEqual(Notification.objects.filter(delivered_at__isnull=True).count(), 0)
        self.assertEqual(deliver_pending(), 0)

    @override_settings(VAPID_PRIVATE_KEY="key", VAPID_SUBJECT="mailto:x@example.com")
    @mock.patch("notifications.service.send_sms", return_value=True)
    @mock.patch("pywebpush.webpush")
    def test_push_success_and_gone_subscription(self, webpush, sms):
        self.sub(self.m_a1)
        gone = self.sub(self.m_a2, "https://push.example.com/2")

        def fake(subscription_info, **kw):
            if subscription_info["endpoint"] == gone.endpoint:
                raise WebPushException("gone", response=mock.Mock(status_code=410))

        webpush.side_effect = fake
        notify([self.m_a1, self.m_a2], T.EVENT_REMINDER, "Reminder", sms_fallback=True)
        deliver_pending()
        a1, a2 = (Notification.objects.get(user=u) for u in (self.m_a1, self.m_a2))
        self.assertEqual((a1.sent_push, a1.sent_sms), (True, False))
        self.assertEqual((a2.sent_push, a2.sent_sms), (False, True))
        self.assertFalse(PushSubscription.objects.filter(pk=gone.pk).exists())
        self.assertEqual(sms.call_count, 1)


class ReminderTests(FeedFixture):
    def setUp(self):
        super().setUp()
        User.objects.filter(pk__in=[self.m_a1.pk, self.m_a2.pk]).update(sms_event_updates=True)
        self.e = self.event(starts_at=self.now + timedelta(hours=30), ends_at=self.now + timedelta(hours=32))
        Registration.objects.create(event=self.e, user=self.m_a1, status="confirmed")
        Registration.objects.create(event=self.e, user=self.m_a2, status="waitlist")

    def test_24h_then_2h_once_each(self):
        self.assertEqual(send_due_reminders(self.now), 0)
        at_24 = self.now + timedelta(hours=7)
        self.assertEqual(send_due_reminders(at_24), 1)
        self.assertEqual(send_due_reminders(at_24 + timedelta(minutes=1)), 0)
        n = Notification.objects.get()
        self.assertEqual((n.user, n.sms_fallback), (self.m_a1, True))
        self.assertEqual(send_due_reminders(self.now + timedelta(hours=28, minutes=30)), 1)
        self.assertEqual(send_due_reminders(self.now + timedelta(hours=29)), 0)
        self.assertEqual(EventReminder.objects.count(), 2)

    def test_late_event_gets_only_the_2h_reminder(self):
        self.assertEqual(send_due_reminders(self.now + timedelta(hours=29)), 1)
        self.assertEqual(send_due_reminders(self.now + timedelta(hours=29, minutes=5)), 0)
        self.assertEqual(Notification.objects.count(), 1)

    def test_cancelled_events_get_none(self):
        self.e.status = Event.Status.CANCELLED
        self.e.save()
        self.assertEqual(send_due_reminders(self.now + timedelta(hours=29)), 0)

    @mock.patch("notifications.service.send_sms", return_value=True)
    def test_tick_command(self, sms):
        with mock.patch("notifications.service.timezone.now", return_value=self.now + timedelta(hours=7)):
            call_command("notify_tick", stdout=mock.Mock())
        self.assertIsNotNone(Notification.objects.get().delivered_at)
        sms.assert_called_once()


class SundayComeFollowMeTests(FeedFixture):
    def test_sent_once_on_sunday_morning_to_active_members(self):
        from datetime import datetime
        from unittest import mock
        from zoneinfo import ZoneInfo

        from accounts.models import User
        from notifications.service import send_sunday_cfm

        accra = ZoneInfo("Africa/Accra")
        week = {"week": 51, "start": "2026-12-14", "end": "2026-12-20", "reading": "Malachi", "title": "“I Have Loved You, Saith the Lord”",
                "url": "https://example.org", "upcoming": False}
        patcher = mock.patch("common.come_follow_me.current_week", return_value=week)
        patcher.start()
        self.addCleanup(patcher.stop)
        active = User.objects.filter(status=User.Status.ACTIVE).count()
        self.assertGreater(active, 0)
        self.assertEqual(send_sunday_cfm(datetime(2026, 12, 20, 7, 59, tzinfo=accra)), 0)  # before 8
        self.assertEqual(send_sunday_cfm(datetime(2026, 12, 19, 9, 0, tzinfo=accra)), 0)   # Saturday
        with mock.patch("django.utils.timezone.now", return_value=datetime(2026, 12, 20, 8, 0, tzinfo=accra)):  # stamp created_at
            self.assertEqual(send_sunday_cfm(datetime(2026, 12, 20, 8, 0, tzinfo=accra)), active)
        self.assertEqual(send_sunday_cfm(datetime(2026, 12, 20, 9, 0, tzinfo=accra)), 0)   # already sent
        self.assertEqual(send_sunday_cfm(datetime(2026, 12, 20, 12, 0, tzinfo=accra)), 0)  # past noon
        self.assertFalse(Notification.objects.filter(type=Notification.Type.COME_FOLLOW_ME, user__status=User.Status.PENDING).exists())
        n = Notification.objects.filter(type=Notification.Type.COME_FOLLOW_ME).first()
        self.assertEqual(n.title, "Come, Follow Me: “I Have Loved You, Saith the Lord”")
        self.assertTrue(n.body.startswith("Malachi · "), n.body)


class ConferenceReminderTests(FeedFixture):
    def test_day_before_conferences_and_devotionals_once(self):
        from datetime import datetime
        from unittest import mock
        from zoneinfo import ZoneInfo

        from accounts.models import User
        from notifications.service import send_conference_reminders

        accra = ZoneInfo("Africa/Accra")
        events = [
            {"title": "April 2027 General Conference", "start": "2027-04-03", "end": "2027-04-04", "time": "10:00 AM", "url": "u", "summary": ""},
            {"title": "2027 Worldwide Relief Society Devotional", "start": "2027-04-03", "end": "2027-04-03", "time": "", "url": "v", "summary": ""},
            {"title": "RootsTech 2027", "start": "2027-04-03", "end": "2027-04-05", "time": "", "url": "w", "summary": ""},
        ]
        active = User.objects.filter(status=User.Status.ACTIVE)
        woman = active.first()
        woman.gender = "female"
        woman.save(update_fields=["gender"])
        active = active.count()
        with mock.patch("common.church_broadcasts.upcoming", return_value=events):
            self.assertEqual(send_conference_reminders(datetime(2027, 4, 2, 8, 59, tzinfo=accra)), 0)  # before 9
            self.assertEqual(send_conference_reminders(datetime(2027, 4, 1, 10, 0, tzinfo=accra)), 0)  # two days before
            self.assertEqual(send_conference_reminders(datetime(2027, 4, 2, 9, 0, tzinfo=accra)), active + 1)  # Relief Society: women only
            self.assertEqual(send_conference_reminders(datetime(2027, 4, 2, 15, 0, tzinfo=accra)), 0)  # already sent
        n = Notification.objects.filter(type=Notification.Type.CHURCH_BROADCAST)
        self.assertEqual(set(n.values_list("title", flat=True)),
                         {"Tomorrow: April 2027 General Conference", "Tomorrow: 2027 Worldwide Relief Society Devotional"})  # not RootsTech
        self.assertIn("10:00 AM Utah time", n.filter(title__contains="General Conference").first().body)
        self.assertEqual(list(n.filter(title__contains="Relief Society").values_list("user", flat=True)), [woman.pk])
