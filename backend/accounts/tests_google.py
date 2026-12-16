from unittest import mock

from django.core.cache import cache
from django.test import TestCase, override_settings

from .models import User

CID = "test-client.apps.googleusercontent.com"


def google_says(**info):
    body = {"aud": CID, "iss": "https://accounts.google.com", "email": "ama@gmail.com", "email_verified": "true", **info}
    return mock.patch("accounts.google.requests.get", return_value=mock.Mock(ok=True, json=lambda: body))


@override_settings(GOOGLE_CLIENT_ID=CID)
class GoogleSignInTests(TestCase):
    def setUp(self):
        cache.clear()

    def sign_in(self):
        return self.client.post("/api/auth/google/", {"credential": "token"})

    def test_matching_email_signs_in(self):
        User.objects.create_user("+233241234567", email="Ama@gmail.com")
        with google_says():
            r = self.sign_in()
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["user"]["phone"], "+233241234567")
        self.assertIn("access", r.json())

    def test_unknown_email_is_told_to_use_phone_first(self):
        with google_says():
            r = self.sign_in()
        self.assertEqual(r.status_code, 404)
        self.assertFalse(User.objects.exists())

    def test_token_for_another_app_or_unverified_email_is_refused(self):
        User.objects.create_user("+233241234567", email="ama@gmail.com")
        for bad in ({"aud": "someone-else"}, {"email_verified": "false"}, {"iss": "evil.com"}):
            with google_says(**bad):
                self.assertEqual(self.sign_in().status_code, 400, bad)

    def test_providers_lists_client_id(self):
        self.assertEqual(self.client.get("/api/auth/providers/").json(), {"google_client_id": CID})

    @override_settings(GOOGLE_CLIENT_ID="")
    def test_turned_off_without_client_id(self):
        self.assertEqual(self.sign_in().status_code, 400)
