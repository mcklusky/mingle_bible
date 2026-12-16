from django.core.management.base import BaseCommand

from community.reel_video import process_pending


class Command(BaseCommand):
    help = "Compress uploaded reels (run by the worker every minute)."

    def handle(self, *args, **options):
        self.stdout.write(f"reels processed: {process_pending()}")
