from unittest import mock

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User

from . import church_news

FEED = b"""<rss><channel>
<item><title>Ghana story</title><pubDate>2026-12-08</pubDate><link>http://news-africa.churchofjesuschrist.org/article/a</link>
<description>Accra | Tuesday | &lt;p&gt;Members &amp;amp; friends served.&lt;/p&gt;</description></item>
<item><title>Bad link</title><pubDate>2026-12-09</pubDate><link>http://evil.example.com/x</link><description>x</description></item>
<item><title>No date</title><pubDate>soon</pubDate><link>https://newsroom.churchofjesuschrist.org/b</link><description>x</description></item>
</channel></rss>"""


class ChurchNewsTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_parse_keeps_safe_items_as_plain_text(self):
        items = church_news.parse("Africa", FEED)
        self.assertEqual(items, [{
            "title": "Ghana story", "date": "2026-12-08", "summary": "Members & friends served.",
            "link": "https://news-africa.churchofjesuschrist.org/article/a", "source": "Africa",
        }])

    def test_endpoint_needs_login_and_caches(self):
        self.assertEqual(self.client.get("/api/church-news/").status_code, 401)
        self.client = APIClient()
        self.client.force_authenticate(User.objects.create_user("+233241234567"))
        ok = mock.Mock(content=FEED, raise_for_status=lambda: None)
        with mock.patch("common.church_news.requests.get", return_value=ok) as get:
            first = self.client.get("/api/church-news/").json()
            self.client.get("/api/church-news/")
        self.assertEqual(len(first), 1)  # same story in both feeds shows once
        self.assertEqual(get.call_count, 2)  # two feeds, fetched once, then cached
