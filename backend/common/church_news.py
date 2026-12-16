"""Church news from the official Newsroom RSS feeds (Africa first, then worldwide).

Only the headline, date, a short plain-text summary and a link back are shown; the full story stays on the
Church's site. Feeds are fetched at most every 30 minutes and shared by all users through the cache.
"""
import html
import logging
import re
import xml.etree.ElementTree as ET
from datetime import date
from urllib.parse import urlsplit

import requests
from django.core.cache import cache
from rest_framework.decorators import api_view
from rest_framework.response import Response

log = logging.getLogger(__name__)

FEEDS = [
    ("Africa", "https://news-gh.churchofjesuschrist.org/rss"),
    ("Worldwide", "https://newsroom.churchofjesuschrist.org/rss"),
]
CACHE_KEY = "church-news:v1"
TTL = 30 * 60
KEEP = 30


def _summary(raw: str) -> str:
    # Descriptions look like "PLACE | Weekday, date | <p>text…" ; keep the text only, never HTML.
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw.split("|", 2)[-1]))
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= 220 else text[:217].rsplit(" ", 1)[0] + "…"


def _safe_link(url: str) -> str | None:
    parts = urlsplit(url.strip())
    host = parts.hostname or ""
    if host != "churchofjesuschrist.org" and not host.endswith(".churchofjesuschrist.org"):
        return None
    return parts._replace(scheme="https").geturl()


def parse(source: str, xml_text: bytes) -> list[dict]:
    items = []
    for item in ET.fromstring(xml_text).iterfind("./channel/item"):
        link = _safe_link(item.findtext("link") or "")
        title = (item.findtext("title") or "").strip()
        try:
            day = date.fromisoformat((item.findtext("pubDate") or "").strip()[:10]).isoformat()
        except ValueError:
            continue
        if link and title:
            items.append({"title": title, "date": day, "summary": _summary(item.findtext("description") or ""), "link": link, "source": source})
    return items


def fetch() -> list[dict]:
    seen, out = set(), []
    for source, url in FEEDS:
        try:
            r = requests.get(url, timeout=10, headers={"User-Agent": "MingleBible/1.0 (+https://minglebible.com)"})
            r.raise_for_status()
            items = parse(source, r.content)
        except (requests.RequestException, ET.ParseError) as e:
            log.warning("church news feed %s failed: %s", url, e)
            continue
        for item in items:
            if item["title"] not in seen:  # the same story can be in both feeds
                seen.add(item["title"])
                out.append(item)
    # Newest first; on the same day Africa stories come before worldwide ones.
    out.sort(key=lambda i: (i["date"], i["source"] == "Africa"), reverse=True)
    return out[:KEEP]


@api_view(["GET"])
def church_news(request):
    items = cache.get(CACHE_KEY)
    if items is None:
        items = fetch()
        cache.set(CACHE_KEY, items, TTL if items else 5 * 60)  # retry sooner if both feeds failed
    return Response(items)
