from datetime import date
from unittest import mock

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User

from . import ysa_devotionals as ysa

PAGE = """
<a class="result" itemscope="itemscope" itemtype="https://schema.org/Event" href="/event/worldwide-devotional-02-2027" aria-label="x">
  <span class="date-line article-location"><!-- single day event --><span><span>6:00 PM</span> | <span>7 February 2027</span></span></span>
  <h2 class="result-text-title" itemprop="name" target="">2027 Worldwide Devotional for Young Adults</h2>
  <p itemprop="description"><span itemprop="eventSummary">With Elder &amp; Sister Rasband.</span></p></a>
<a class="result" itemscope="itemscope" itemtype="https://schema.org/Event" href="/event/youth" aria-label="x">
  <span class="date-line article-location"><span><span>16 January 2027 - 31 January 2027</span></span></span>
  <h2 class="result-text-title" itemprop="name" target="">Worldwide Event for Youth</h2></a>
<a class="result" itemscope="itemscope" itemtype="https://schema.org/Event" href="/event/ya-may" aria-label="x">
  <span class="date-line article-location"><span><span>2 May 2027 - 9 May 2027</span></span></span>
  <h2 class="result-text-title" itemprop="name" target="">Worldwide Devotional for Young Adults</h2></a>
"""


class YsaDevotionalTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_parse_keeps_young_adult_events(self):
        events = ysa.parse(PAGE)
        self.assertEqual(events[0], {"title": "2027 Worldwide Devotional for Young Adults", "start": "2027-02-07", "end": "2027-02-07",
                                     "url": "https://newsroom.churchofjesuschrist.org/event/worldwide-devotional-02-2027",
                                     "summary": "With Elder & Sister Rasband."})
        self.assertEqual([(e["start"], e["end"]) for e in events], [("2027-02-07", "2027-02-07"), ("2027-05-02", "2027-05-09")])

    def test_upcoming_drops_past_and_caches(self):
        with mock.patch.object(ysa, "fetch", return_value=ysa.parse(PAGE)) as fetch:
            self.assertEqual(len(ysa.upcoming(date(2027, 2, 8))), 1)
            self.assertEqual(len(ysa.upcoming(date(2027, 1, 1))), 2)
            self.assertEqual(fetch.call_count, 1)

    def test_endpoint_needs_login(self):
        c = APIClient()
        self.assertEqual(c.get("/api/ysa-devotionals/").status_code, 401)
        c.force_authenticate(User.objects.create_user(phone="+233200009998"))
        with mock.patch.object(ysa, "fetch", return_value=[]):
            self.assertEqual(c.get("/api/ysa-devotionals/").json(), {"events": []})
