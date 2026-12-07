import re
from datetime import timedelta

from django.core import mail
from django.test import override_settings

from community.models import Comment, ContentStatus, Post, PostImage
from community.tests import jpeg
from events.models import CheckIn, Registration
from events.tests import EventFixture
from moderation.models import AuditLog

from .models import OTPCode, RoleAssignment, User

R = Registration.Status


@override_settings(OTP_CHANNEL="email", EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class AccountDeletionTests(EventFixture):
    def code_for(self, user):
        user.email = user.email or "ama@example.com"
        user.save()
        self.assertEqual(self.client.post("/api/auth/otp/request/", {"phone": user.phone}).status_code, 202)
        return re.search(r"\d{6}", mail.outbox[-1].body).group()

    def delete(self, user, code):
        return self.client_for(user).delete("/api/me/", {"code": code}, format="json")

    def test_wrong_or_missing_code_keeps_account(self):
        self.code_for(self.m_a1)
        self.assertEqual(self.delete(self.m_a1, "").status_code, 400)
        self.assertEqual(self.delete(self.m_a1, "000000").status_code, 400)
        self.m_a1.refresh_from_db()
        self.assertEqual(self.m_a1.status, User.Status.ACTIVE)

    def test_delete_removes_personal_data_and_content_keeps_attendance(self):
        u = self.m_a1
        u.first_name, u.bio = "Ama", "hi"
        u.save()
        RoleAssignment.objects.create(user=u, role="moderator", scope_type="gathering_place", scope_id=self.gp.id)
        post = Post.objects.create(author=u, feed_type="gathering_place", feed_id=self.gp.id, text="secret", is_pinned=True)
        img = PostImage.objects.create(post=post, file=jpeg())
        comment = Comment.objects.create(post=post, author=self.m_a2, text="nice")
        own_comment = Comment.objects.create(post=post, author=u, text="mine")

        past = self.event(starts_at=self.now - timedelta(days=2), ends_at=self.now - timedelta(days=2) + timedelta(hours=2))
        past_reg = Registration.objects.create(event=past, user=u, status=R.CONFIRMED)
        CheckIn.objects.create(event=past, user=u, registration=past_reg, method="manual", checked_in_at=past.starts_at)
        full = self.event(title="Full", capacity=1)
        Registration.objects.create(event=full, user=u, status=R.CONFIRMED)
        waiting = Registration.objects.create(event=full, user=self.m_a2, status=R.WAITLIST)

        old_phone = u.phone
        r = self.delete(u, self.code_for(u))
        self.assertEqual(r.status_code, 204, r.content)

        u.refresh_from_db()
        self.assertEqual(u.status, User.Status.DELETED)
        self.assertNotEqual(u.phone, old_phone)
        self.assertEqual((u.email, u.first_name, u.bio, u.qr_token), (None, "", "", None))
        self.assertFalse(u.roles.exists())
        post.refresh_from_db()
        self.assertEqual((post.status, post.text, post.is_pinned), (ContentStatus.DELETED, "", False))
        self.assertFalse(PostImage.objects.filter(pk=img.pk).exists())
        own_comment.refresh_from_db()
        self.assertEqual((own_comment.status, own_comment.text), (ContentStatus.DELETED, ""))
        comment.refresh_from_db()
        self.assertEqual(comment.text, "nice")  # other people's comments untouched
        self.assertFalse(OTPCode.objects.filter(phone=old_phone).exists())
        # Past attendance stays as an anonymous count; future seat goes to the waitlist.
        self.assertTrue(CheckIn.objects.filter(event=past).exists())
        waiting.refresh_from_db()
        self.assertEqual(waiting.status, R.CONFIRMED)
        self.assertTrue(AuditLog.objects.filter(action="account_deleted", object_id=u.pk).exists())

        # Old tokens stop working, and the phone can sign up again as a fresh account.
        r = self.client.post("/api/auth/otp/request/", {"phone": old_phone, "email": "new@example.com"})
        self.assertEqual(r.status_code, 202)
        code = re.search(r"\d{6}", mail.outbox[-1].body).group()
        r = self.client.post("/api/auth/otp/verify/", {"phone": old_phone, "code": code})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["is_new"])

    def test_jwt_rejected_after_delete(self):
        u = self.m_a1
        code = self.code_for(u)
        r = self.client.post("/api/auth/otp/verify/", {"phone": u.phone, "code": code})
        access = r.json()["access"]
        code = self.code_for(u)
        r = self.client.delete("/api/me/", {"code": code}, content_type="application/json", HTTP_AUTHORIZATION=f"Bearer {access}")
        self.assertEqual(r.status_code, 204)
        self.assertEqual(self.client.get("/api/me/", HTTP_AUTHORIZATION=f"Bearer {access}").status_code, 401)


class DataExportTests(EventFixture):
    def test_export_has_my_data_only(self):
        u = self.m_a1
        u.first_name, u.qr_token = "Ama", "secret-token"
        u.save()
        ev = self.event()
        Registration.objects.create(event=ev, user=u, status=R.CONFIRMED)
        Post.objects.create(author=u, feed_type="gathering_place", feed_id=self.gp.id, text="mine")
        Post.objects.create(author=self.m_a2, feed_type="gathering_place", feed_id=self.gp.id, text="theirs")
        r = self.client_for(u).get("/api/me/export/")
        self.assertEqual(r.status_code, 200)
        self.assertIn("attachment;", r["Content-Disposition"])
        data = r.json()
        self.assertEqual(data["profile"]["first_name"], "Ama")
        self.assertEqual([p["text"] for p in data["posts"]], ["mine"])
        self.assertEqual(data["registrations"][0]["event_title"], "YSA Devotional")
        self.assertNotIn("secret-token", r.content.decode())
        self.assertTrue(AuditLog.objects.filter(action="data_exported").exists())

    def test_needs_login(self):
        self.assertEqual(self.client.get("/api/me/export/").status_code, 401)


class DeletionCoversNewerDataTests(EventFixture):
    """Deletion anonymises the user row, so nothing cascades: each personal table must be cleared explicitly."""

    @override_settings(MEDIA_ROOT=__import__("tempfile").mkdtemp())
    def test_family_birthdays_and_event_photos_removed(self):
        import datetime

        from community.models import BirthdayWish
        from faith.models import Ancestor, FamilyHistoryLog
        from accounts.deletion import delete_account
        from events.models import EventPhoto

        u = self.m_a1
        Ancestor.objects.create(user=u, position=2, name="Kofi")
        FamilyHistoryLog.objects.create(user=u, gathering_place=self.gp, date=datetime.date.today(), kind="indexed", count=5)
        BirthdayWish.objects.create(sender=self.m_a2, recipient=u, year=2026)
        BirthdayWish.objects.create(sender=u, recipient=self.m_a2, year=2026)
        photo = EventPhoto.objects.create(event=self.event(), author=u, file=jpeg())
        path = photo.file.path
        with self.captureOnCommitCallbacks(execute=True):
            delete_account(u)
        self.assertFalse(Ancestor.objects.filter(user=u).exists())
        self.assertFalse(FamilyHistoryLog.objects.filter(user=u).exists())
        self.assertFalse(BirthdayWish.objects.exists())
        self.assertFalse(EventPhoto.objects.filter(author=u).exists())
        self.assertFalse(__import__("os").path.exists(path))
