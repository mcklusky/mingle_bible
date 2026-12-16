import gzip
import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from scriptures.models import Book, Verse

DATA = Path(__file__).resolve().parents[2] / "data" / "standard_works.json.gz"


class Command(BaseCommand):
    help = "Load the standard works (Bible KJV, Book of Mormon, D&C, Pearl of Great Price). Safe to run again."

    def add_arguments(self, parser):
        parser.add_argument("--file", default=str(DATA))

    @transaction.atomic
    def handle(self, *args, file, **opts):
        volumes = json.loads(gzip.decompress(Path(file).read_bytes()))
        total = sum(len(b["verses"]) for v in volumes for b in v["books"])
        if Verse.objects.count() == total:
            self.stdout.write(f"Already loaded ({total} verses). Nothing to do.")
            return
        Verse.objects.all().delete()
        Book.objects.all().delete()
        order = 0
        for vol in volumes:
            for b in vol["books"]:
                order += 1
                book = Book.objects.create(
                    volume=vol["slug"], volume_title=vol["title"], name=b["name"], order=order,
                    chapters=max(c for c, _, _ in b["verses"]),
                )
                Verse.objects.bulk_create(
                    [Verse(book=book, chapter=c, number=n, text=t) for c, n, t in b["verses"]], batch_size=2000
                )
        self.stdout.write(self.style.SUCCESS(f"Loaded {order} books and {total} verses."))
