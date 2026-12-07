from django.core.management.base import BaseCommand

from notifications.service import deliver_pending, send_due_reminders


class Command(BaseCommand):
    help = "Queue due event reminders, then deliver pending notifications. Run every minute from cron."

    def handle(self, *args, **options):
        queued = send_due_reminders()
        delivered = deliver_pending()
        self.stdout.write(f"reminders queued: {queued}, notifications delivered: {delivered}")
