import re
from unittest import mock

from django.db import IntegrityError
from django.test import TestCase

from org.models import Country, Region, Stake, Ward

from . import otp
from .models import User


class PhoneTests(TestCase):
    def test_normalize(self):
        for raw in ["024 123 4567", "233241234567", "+233 24-123-4567"]:
            self.assertEqual(otp.normalize_phone(raw), "+233241234567")
        with self.assertRaises(otp.OTPError):
            otp.normalize_phone("12345")


class OTPFlowTests(TestCase):
    phone = "+233241234567"

    def request_code(self):
        with mock.patch.object(otp, "send_sms") as sms:
            r = self.client.post("/api/auth/otp/request/", {"phone": "0241234567"})
        self.assertEqual(r.status_code, 202)
        return re.search(r"\d{6}", sms.call_args.args[1]).group()

    def test_login_creates_user_and_me_works(self):
        code = self.request_code()
        r = self.client.post("/api/auth/otp/verify/", {"phone": self.phone, "code": code})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["is_new"])
        me = self.client.get("/api/me/", HTTP_AUTHORIZATION=f"Bearer {r.json()['access']}")
        self.assertEqual(me.json()["phone"], self.phone)
        self.assertEqual(me.json()["status"], "pending")
        # code is single use
        again = self.client.post("/api/auth/otp/verify/", {"phone": self.phone, "code": code})
        self.assertEqual(again.status_code, 400)

    def test_wrong_code_locks_after_max_attempts(self):
        code = self.request_code()
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(5):
            self.client.post("/api/auth/otp/verify/", {"phone": self.phone, "code": wrong})
        r = self.client.post("/api/auth/otp/verify/", {"phone": self.phone, "code": code})
        self.assertEqual(r.status_code, 400)
        self.assertFalse(User.objects.exists())

    def test_send_limit_per_phone(self):
        for _ in range(5):
            self.request_code()
        r = self.client.post("/api/auth/otp/request/", {"phone": self.phone})
        self.assertEqual(r.status_code, 429)

    def test_me_requires_auth(self):
        self.assertEqual(self.client.get("/api/me/").status_code, 401)


class UserConstraintTests(TestCase):
    def test_friend_cannot_have_ward(self):
        gh = Country.objects.create(name="Ghana", code="GH")
        stake = Stake.objects.create(region=Region.objects.create(country=gh, name="Greater Accra"), name="Christiansborg")
        ward = Ward.objects.create(stake=stake, name="Osu")
        with self.assertRaises(IntegrityError):
            User.objects.create_user("+233200000000", membership_type="friend", ward=ward)
