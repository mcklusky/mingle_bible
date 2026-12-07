import re
from unittest import mock

from django.core import mail
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from moderation.models import AuditLog

from .models import User

OLD, NEW = "+233241234567", "+233209999999"


class PhoneChangeBase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(OLD, email="ama@example.com", status=User.Status.ACTIVE)
        self.c = APIClient()
        self.c.force_authenticate(self.user)

    def post(self, **body):
        return self.c.post("/api/me/phone/", body, format="json")


@override_settings(OTP_CHANNEL="email", EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class EmailChannelTests(PhoneChangeBase):
    def code(self):
        return re.search(r"\d{6}", mail.outbox[-1].body).group()

    def test_change_with_code_sent_to_own_email(self):
        r = self.post(phone="020 999 9999")
        self.assertEqual((r.status_code, r.json()["sent_to"]), (202, "a***@example.com"))
        self.assertEqual(mail.outbox[-1].to, ["ama@example.com"])
        self.assertEqual(self.post(phone=NEW, code="000000").status_code, 400)
        r = self.post(phone=NEW, code=self.code())
        self.assertEqual((r.status_code, r.json()["phone"]), (200, NEW))
        self.user.refresh_from_db()
        self.assertEqual(self.user.phone, NEW)
        self.assertTrue(AuditLog.objects.filter(action="phone_changed").exists())

    def test_refused_cases(self):
        User.objects.create_user("+233208888888")
        self.assertEqual(self.post(phone="+233208888888").status_code, 400)  # taken
        self.assertEqual(self.post(phone=OLD).status_code, 400)  # same
        self.assertEqual(self.post(phone="123").status_code, 400)  # invalid
        self.user.email = None
        self.user.save()
        self.assertIn("phone", self.post(phone=NEW).json())  # no email to send to
        self.assertEqual(mail.outbox, [])

    def test_needs_login(self):
        self.assertEqual(APIClient().post("/api/me/phone/", {"phone": NEW}).status_code, 401)


@override_settings(OTP_CHANNEL="sms")
class SmsChannelTests(PhoneChangeBase):
    def test_code_goes_to_new_phone(self):
        with mock.patch("accounts.otp.send_sms") as sms:
            r = self.post(phone=NEW)
        self.assertEqual((r.status_code, r.json()["sent_to"]), (202, NEW))
        phone, text = sms.call_args.args
        self.assertEqual(phone, NEW)
        r = self.post(phone=NEW, code=re.search(r"\d{6}", text).group())
        self.assertEqual(r.status_code, 200)
