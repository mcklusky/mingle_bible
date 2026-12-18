"""Upcoming Church-wide conferences and devotionals (General Conference, young adult and other worldwide
devotionals, RootsTech), read from the Church Newsroom events list.

The list shows the Church's next events (schema.org Event markup); we keep conferences and devotionals that
young adults can attend. Cached for six hours and shared by all users, so the Newsroom is asked at most four
times a day.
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
CACHE_KEY = "church-broadcasts:v1"
TTL = 6 * 3600
EVENT_RE = re.compile(r'<a class="result"[^>]*schema\.org/Event[^>]*href="(/event/[^"]+)"[^>]*>(.*?)</a>', re.S)
DATE_RE = re.compile(r"\d{1,2} [A-Z][a-z]+ \d{4}")
TIME_RE = re.compile(r"\d{1,2}:\d\d [AP]M")
KEEP = re.compile(r"conference|devotional|rootstech", re.I)
SKIP = re.compile(r"youth|training|instruction|calendar", re.I)  # not for young adults, or not an event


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
        when = _text(line.group(1)) if line else ""
        days = DATE_RE.findall(when)
        if not KEEP.search(title) or SKIP.search(title) or not days:
            continue
        try:
            start, end = _day(days[0]), _day(days[-1])
        except ValueError:
            continue
        summary = re.search(r'itemprop="eventSummary">(.*?)</span>', body, re.S)
        time = TIME_RE.search(when)
        out.append({"title": title, "start": start.isoformat(), "end": end.isoformat(), "url": SITE + path,
                    "time": time.group(0) if time else "",
                    "summary": _text(summary.group(1)) if summary else ""})
    return out


def fetch() -> list[dict]:
    try:
        r = requests.get(SITE + "/events", timeout=10, headers={"User-Agent": "MingleBible/1.0"})
        r.raise_for_status()
        return parse(r.text)
    except requests.RequestException:
        log.warning("Church broadcasts fetch failed")
        return []


def upcoming(today: date) -> list[dict]:
    events = cache.get(CACHE_KEY)
    if events is None:
        events = fetch()
        cache.set(CACHE_KEY, events, TTL if events else 3600)
    return [e for e in events if e["end"] >= today.isoformat()]


@api_view(["GET"])
def church_broadcasts(request):
    return Response({"events": upcoming(timezone.localdate())})
