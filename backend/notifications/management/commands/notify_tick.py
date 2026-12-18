from django.core.management.base import BaseCommand

from moderation.suspensions import lift_expired_suspensions
from notifications.service import deliver_pending, send_conference_reminders, send_due_reminders, send_sunday_cfm


class Command(BaseCommand):
    help = "Queue due event reminders, then deliver pending notifications. Run every minute from cron."

    def handle(self, *args, **options):
        lifted = lift_expired_suspensions()  # before delivery so the "back to normal" notice goes out this tick
        queued = send_due_reminders() + send_sunday_cfm() + send_conference_reminders()
        delivered = deliver_pending()
        self.stdout.write(f"suspensions lifted: {lifted}, reminders queued: {queued}, notifications delivered: {delivered}")
