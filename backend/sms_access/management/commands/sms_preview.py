from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction

from sms_access.views import _message_reply


class Command(BaseCommand):
    help = "Preview the SMS event menu locally without contacting an SMS provider."

    def add_arguments(self, parser):
        parser.add_argument("phone", help="Caller phone in Ghana local or E.164 format")
        parser.add_argument("message", nargs="*", help="Message body, e.g. EVENTS or JOIN 1A2B3C4D")
        parser.add_argument(
            "--apply", action="store_true", help="Commit a registration to the local database (no SMS is sent)."
        )

    def handle(self, *args, **options):
        message = " ".join(options["message"])
        keyword = settings.ESMS_KEYWORD
        if message.upper().startswith(keyword + " "):
            message = message[len(keyword):].strip()

        if options["apply"]:
            reply = _message_reply(options["phone"], message)
            suffix = " Local registration changes were applied; no SMS was sent."
        else:
            with transaction.atomic():
                reply = _message_reply(options["phone"], message)
                transaction.set_rollback(True)
            suffix = " Preview only; database changes were rolled back."
        self.stdout.write(reply + "\n" + suffix)
