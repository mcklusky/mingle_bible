from django.core.management.base import BaseCommand

from community.reel_video import process_pending
from messaging import video as chat_video


class Command(BaseCommand):
    help = "Compress uploaded reels and chat videos (run by the worker every minute)."

    def handle(self, *args, **options):
        self.stdout.write(f"reels processed: {process_pending()}, chat videos: {chat_video.process_pending()}")
