from datetime import date
from unittest import mock

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User

from . import come_follow_me as cfm

CONTENTS = """<ul>
<li data-content-type="chapter" data-date-end="2026-12-20" data-date-start="2026-12-14">
<article><a href="/study/manual/x/51?lang=eng"><div class="eden-headings-h4 eden-horizontal-tiles-body__title">Malachi</div></a></article></li>
<li data-content-type="chapter" data-date-end="2026-12-27" data-date-start="2026-12-21">
<article><a href="/study/manual/x/52?lang=eng"><div class="eden-headings-h4 eden-horizontal-tiles-body__title">Christmas</div></a></article></li>
</ul>"""
WEEK_PAGE = '<title>Close</title><meta property="og:title" content="December 14–20. “I Have Loved You, Saith the Lord”: Malachi"/>'


class ComeFollowMeTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_manual_follows_the_four_year_rotation(self):
        self.assertEqual(cfm.manual(2026), "come-follow-me-for-home-and-church-old-testament-2026")
        self.assertEqual(cfm.manual(2027), "come-follow-me-for-home-and-church-new-testament-2027")
        self.assertEqual(cfm.manual(2028), "come-follow-me-for-home-and-church-book-of-mormon-2028")
        self.assertEqual(cfm.manual(2029), "come-follow-me-for-home-and-church-doctrine-and-covenants-2029")

    def test_parse(self):
        self.assertEqual(cfm.parse_contents(CONTENTS)[0], {"week": 51, "start": "2026-12-14", "end": "2026-12-20", "reading": "Malachi"})
        self.assertEqual(cfm.parse_title(WEEK_PAGE, "Malachi"), "“I Have Loved You, Saith the Lord”")
        self.assertEqual(cfm.parse_title("", "Malachi"), "Malachi")

    def fake_get(self, url):
        if url.endswith("old-testament-2026?lang=eng"):
            return CONTENTS
        if url.endswith("/51?lang=eng"):
            return WEEK_PAGE
        return None  # 2027 not published

    def test_current_week_upcoming_and_caching(self):
        with mock.patch.object(cfm, "_get", side_effect=self.fake_get) as get:
            w = cfm.current_week(date(2026, 12, 18))
            self.assertEqual((w["week"], w["title"], w["upcoming"]), (51, "“I Have Loved You, Saith the Lord”", False))
            self.assertTrue(w["url"].endswith("old-testament-2026/51?lang=eng"))
            calls = get.call_count
            cfm.current_week(date(2026, 12, 18))
            self.assertEqual(get.call_count, calls)  # cached, misses included
            self.assertTrue(cfm.current_week(date(2026, 12, 10))["upcoming"])
            self.assertIsNone(cfm.current_week(date(2026, 12, 30)))  # next year not published yet

    def test_endpoint_needs_login(self):
        c = APIClient()
        self.assertEqual(c.get("/api/come-follow-me/").status_code, 401)
        c.force_authenticate(User.objects.create_user(phone="+233200009999"))
        with mock.patch.object(cfm, "_get", return_value=None):
            self.assertEqual(c.get("/api/come-follow-me/").json(), {"week": None})
