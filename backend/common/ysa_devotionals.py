"""Upcoming Worldwide Devotionals for Young Adults, read from the Church Newsroom events list.

The list shows the Church's next events (schema.org Event markup); we keep the young adult ones. Cached for six
hours and shared by all users, so the Newsroom is asked at most four times a day.
"""
import html
import logging
import re
from datetime import date, datetime

import requests
from django.core.cache import cache
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

log = logging.getLogger(__name__)

SITE = "https://newsroom.churchofjesuschrist.org"
CACHE_KEY = "ysa-devotionals:v1"
TTL = 6 * 3600
EVENT_RE = re.compile(r'<a class="result"[^>]*schema\.org/Event[^>]*href="(/event/[^"]+)"[^>]*>(.*?)</a>', re.S)
DATE_RE = re.compile(r"\d{1,2} [A-Z][a-z]+ \d{4}")


def _text(raw: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<!--.*?-->|<[^>]+>", " ", raw, flags=re.S))).strip()


def _day(s: str) -> date:
    return datetime.strptime(s, "%d %B %Y").date()


def parse(page: str) -> list[dict]:
    out = []
    for path, body in EVENT_RE.findall(page):
        title = re.search(r'itemprop="name"[^>]*>(.*?)</h2>', body, re.S)
        title = _text(title.group(1)) if title else ""
        line = re.search(r'class="date-line[^"]*">(.*?)</span>\s*</span>', body, re.S)
        days = DATE_RE.findall(_text(line.group(1))) if line else []
        if "young adult" not in title.lower() or not days:
            continue
        try:
            start, end = _day(days[0]), _day(days[-1])
        except ValueError:
            continue
        summary = re.search(r'itemprop="eventSummary">(.*?)</span>', body, re.S)
        out.append({"title": title, "start": start.isoformat(), "end": end.isoformat(), "url": SITE + path,
                    "summary": _text(summary.group(1)) if summary else ""})
    return out


def fetch() -> list[dict]:
    try:
        r = requests.get(SITE + "/events", timeout=10, headers={"User-Agent": "MingleBible/1.0"})
        r.raise_for_status()
        return parse(r.text)
    except requests.RequestException:
        log.warning("YSA devotionals fetch failed")
        return []


def upcoming(today: date) -> list[dict]:
    events = cache.get(CACHE_KEY)
    if events is None:
        events = fetch()
        cache.set(CACHE_KEY, events, TTL if events else 3600)
    return [e for e in events if e["end"] >= today.isoformat()]


@api_view(["GET"])
def ysa_devotionals(request):
    return Response({"events": upcoming(timezone.localdate())})
