import gzip
import json
import re

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Book, Verse

ALIASES = {"d&c": "Doctrine and Covenants", "dc": "Doctrine and Covenants", "jsm": "Joseph Smith—Matthew", "jsh": "Joseph Smith—History"}
REF = re.compile(r"^\s*(.+?)\s+(\d+)(?::(\d+))?\s*$")


def find_reference(q):
    """'John 3:16', 'alma 32', 'D&C 4' -> (book, chapter, verse) or None."""
    m = REF.match(q)
    if not m:
        return None
    name = ALIASES.get(m.group(1).lower(), m.group(1))
    book = Book.objects.filter(name__iexact=name).first()
    chapter = int(m.group(2))
    if not book or not 1 <= chapter <= book.chapters:
        return None
    return book, chapter, int(m.group(3)) if m.group(3) else None


class Library(APIView):
    def get(self, request):
        volumes = []
        for b in Book.objects.all():
            if not volumes or volumes[-1]["slug"] != b.volume:
                volumes.append({"slug": b.volume, "title": b.volume_title, "books": []})
            volumes[-1]["books"].append({"id": b.id, "name": b.name, "chapters": b.chapters})
        return Response(volumes)


class Chapter(APIView):
    def get(self, request, book, chapter):
        book = get_object_or_404(Book, pk=book)
        verses = list(book.verses.filter(chapter=chapter).values("number", "text"))
        if not verses:
            return Response({"detail": "Chapter not found."}, status=404)
        label = "Section" if book.volume == "dc" else "Chapter"
        return Response({
            "book": {"id": book.id, "name": book.name, "chapters": book.chapters},
            "chapter": chapter, "title": f"{book.name} {chapter}" if book.volume != "dc" else f"{label} {chapter}",
            "verses": verses,
        })


class Search(APIView):
    def get(self, request):
        q = " ".join(request.query_params.get("q", "").split())[:100]
        ref = find_reference(q)
        if ref:
            book, chapter, verse = ref
            return Response({"go": {"book": book.id, "chapter": chapter, "verse": verse}, "results": []})
        if len(q) < 3:
            return Response({"go": None, "results": []})
        hits = Verse.objects.select_related("book")
        for word in re.findall(r"[\w']+", q)[:8]:  # every word, ignoring punctuation between them
            hits = hits.filter(text__icontains=word)
        hits = hits[:50]
        return Response({"go": None, "results": [
            {"book": v.book_id, "chapter": v.chapter, "verse": v.number, "reference": f"{v.book.name} {v.chapter}:{v.number}", "text": v.text}
            for v in hits
        ]})


_pack = {"count": None, "gz": b""}


def offline_pack():
    """Every book and verse as one gzipped JSON file, built once per process (decision 071)."""
    count = Verse.objects.count()
    if _pack["count"] != count:
        books = {b.id: {"id": b.id, "name": b.name, "chapters": b.chapters, "verses": []} for b in Book.objects.all()}
        for book_id, c, n, t in Verse.objects.order_by("book__order", "chapter", "number").values_list("book_id", "chapter", "number", "text"):
            books[book_id]["verses"].append([c, n, t])
        volumes = []
        for b in Book.objects.all():
            if not volumes or volumes[-1]["slug"] != b.volume:
                volumes.append({"slug": b.volume, "title": b.volume_title, "books": []})
            volumes[-1]["books"].append(books[b.id])
        raw = json.dumps({"version": count, "volumes": volumes}, ensure_ascii=False, separators=(",", ":")).encode()
        _pack.update(count=count, gz=gzip.compress(raw, 6, mtime=0))
    return _pack["gz"]


class Download(APIView):
    def get(self, request):
        res = HttpResponse(offline_pack(), content_type="application/json")
        res["Content-Encoding"] = "gzip"
        res["Cache-Control"] = "private, max-age=86400"
        return res
