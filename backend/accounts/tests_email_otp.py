import re
from unittest import mock

from django.core import mail
from django.core.cache import cache
from django.test import TestCase, override_settings

from .models import User

PHONE = "+233241234567"


@override_settings(OTP_CHANNEL="email", EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class EmailOTPTests(TestCase):
    def setUp(self):
        cache.clear()  # login endpoints are rate-limited per IP; other tests share the counter

    def ask(self, **body):
        return self.client.post("/api/auth/otp/request/", {"phone": PHONE, **body})

    def code(self):
        return re.search(r"\d{6}", mail.outbox[-1].body).group()

    def test_new_user_needs_email_then_gets_it_saved(self):
        r = self.ask()
        self.assertEqual(r.status_code, 400)
        self.assertIn("email", r.json())
        r = self.ask(email="ama@example.com")
        self.assertEqual((r.status_code, r.json()["sent_to"]), (202, "a***@example.com"))
        self.assertEqual(mail.outbox[-1].to, ["ama@example.com"])
        html = mail.outbox[-1].alternatives[0][0]
        self.assertIn(self.code(), html)
        self.assertIn("Mingle Bible", html)
        r = self.client.post("/api/auth/otp/verify/", {"phone": PHONE, "code": self.code()})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(User.objects.get(phone=PHONE).email, "ama@example.com")

    def test_existing_user_only_gets_code_at_own_email(self):
        User.objects.create_user(PHONE, email="owner@example.com")
        r = self.ask(email="attacker@example.com")
        self.assertEqual(r.status_code, 202)
        self.assertEqual(mail.outbox[-1].to, ["owner@example.com"])

    def test_existing_user_without_email_is_refused(self):
        User.objects.create_user(PHONE)
        self.assertEqual(self.ask(email="someone@example.com").status_code, 400)
        self.assertEqual(mail.outbox, [])

    def test_email_taken_by_other_account(self):
        User.objects.create_user("+233200000001", email="Taken@example.com")
        self.assertEqual(self.ask(email="taken@example.com").status_code, 400)

    @override_settings(OTP_SHOW_CODE=True)
    def test_show_code_returns_code_without_sending_except_staff(self):
        r = self.ask(email="ama@example.com")
        self.assertEqual(r.status_code, 202)
        self.assertEqual(mail.outbox, [])
        r = self.client.post("/api/auth/otp/verify/", {"phone": PHONE, "code": r.json()["debug_code"]})
        self.assertEqual(r.status_code, 200)
        User.objects.create_user("+233200000009", email="boss@example.com", is_staff=True)
        r = self.client.post("/api/auth/otp/request/", {"phone": "+233200000009"})
        self.assertNotIn("debug_code", r.json())
        self.assertEqual(mail.outbox[-1].to, ["boss@example.com"])

    def test_send_failure_is_503(self):
        with mock.patch("accounts.otp.send_mail", side_effect=OSError("smtp down")):
            self.assertEqual(self.ask(email="ama@example.com").status_code, 503)
