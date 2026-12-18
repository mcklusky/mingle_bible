"""This week's Come, Follow Me lesson, read automatically from the Church's study site.

Each year's manual follows a fixed four-year rotation and URL pattern, so a new year appears on its own as soon
as the Church publishes it. The manual's contents page gives every week's dates and reading; the week's own page
gives its title. Both are cached and shared by all users, so the Church site is asked at most a few times a day.
"""
import html
import logging
import re
from datetime import date

import requests
from django.core.cache import cache
from rest_framework.decorators import api_view
from rest_framework.response import Response

log = logging.getLogger(__name__)

SITE = "https://www.churchofjesuschrist.org/study/manual/"
BOOKS = {0: "book-of-mormon", 1: "doctrine-and-covenants", 2: "old-testament", 3: "new-testament"}  # year % 4
HANDBOOK_URL = SITE + "general-handbook?lang=eng"
OK_TTL = 24 * 3600
MISS_TTL = 3600  # not published yet, or the site is down: try again in an hour

WEEK_RE = re.compile(
    r'<li data-content-type="chapter" data-date-end="(\d{4}-\d\d-\d\d)" data-date-start="(\d{4}-\d\d-\d\d)">'
    r'.*?href="[^"]*?/(\d+)\?lang=eng".*?eden-horizontal-tiles-body__title">(.*?)</div>', re.S)


def manual(year: int) -> str:
    return f"come-follow-me-for-home-and-church-{BOOKS[year % 4]}-{year}"


def _get(url: str) -> str | None:
    try:
        r = requests.get(url, timeout=10, headers={"User-Agent": "MingleBible/1.0"})
        return r.text if r.status_code == 200 else None
    except requests.RequestException:
        log.warning("Come Follow Me fetch failed: %s", url)
        return None


def _text(raw: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", raw))).strip()


def parse_contents(page: str) -> list[dict]:
    return [{"week": int(n), "start": start, "end": end, "reading": _text(reading)}
            for end, start, n, reading in WEEK_RE.findall(page)]


def parse_title(page: str, reading: str) -> str:
    """Week pages are titled "December 14–20. “I Have Loved You, Saith the Lord”: Malachi"."""
    m = re.search(r'<meta property="og:title" content="([^"]*)"', page)  # <title> can be an icon's ("Close")
    title = _text(m.group(1)) if m else ""
    title = re.sub(r"^[A-Z][a-z]+ \d+\s*[–-]\s*(?:[A-Z][a-z]+ )?\d+\.\s*", "", title)  # drop the dates
    if reading and title.endswith(": " + reading):
        title = title[: -len(reading) - 2]
    return title or reading


def _cached(key: str, load):
    value = cache.get(key)
    if value is None:
        value = load()
        cache.set(key, value or "", OK_TTL if value else MISS_TTL)
    return value or None


def weeks(year: int) -> list[dict] | None:
    return _cached(f"cfm:contents:{year}", lambda: parse_contents(_get(f"{SITE}{manual(year)}?lang=eng") or ""))


def current_week(day: date) -> dict | None:
    """The week containing `day`; else the next one to start (marked upcoming); None if nothing is published."""
    iso, upcoming = day.isoformat(), None
    for year in (day.year, day.year + 1):  # week 1 of next year starts in late December
        for w in weeks(year) or []:
            if w["start"] <= iso <= w["end"]:
                return _finish(year, w, False)
            if w["start"] > iso and (upcoming is None or w["start"] < upcoming[1]["start"]):
                upcoming = (year, w)
    return _finish(*upcoming, True) if upcoming else None


def _finish(year: int, w: dict, upcoming: bool) -> dict:
    url = f"{SITE}{manual(year)}/{w['week']:02d}?lang=eng"
    title = _cached(f"cfm:title:{year}:{w['week']}", lambda: parse_title(_get(url) or "", w["reading"]))
    return {**w, "title": title or w["reading"], "url": url, "upcoming": upcoming}


@api_view(["GET"])
def come_follow_me(request):
    from django.utils import timezone
    return Response({"week": current_week(timezone.localdate())})
