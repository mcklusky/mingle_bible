import json
from datetime import datetime, timezone

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction
from django.test import RequestFactory
from django.test.utils import override_settings

from ussd import SharedUSSD


class Command(BaseCommand):
    help = "Preview a shared USSD menu response locally without a provider."

    def add_arguments(self, parser):
        parser.add_argument("phone", help="Caller phone in Ghana local or E.164 format")
        parser.add_argument("data", nargs="?", default="", help="Accumulated menu path, e.g. 1*2 or 1*2*1")
        parser.add_argument(
            "--apply", action="store_true", help="Commit a registration to the local database (no provider call)."
        )

    def handle(self, *args, **options):
        token = settings.USSD_CALLBACK_TOKEN or "local-ussd-preview"
        payload = {
            "msisdn": options["phone"],
            "sequenceID": "local-preview",
            "data": options["data"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        request = RequestFactory().post(
            "/api/ussd/shared/local-preview/", data=json.dumps(payload), content_type="application/json"
        )

        def preview():
            with override_settings(USSD_CALLBACK_TOKEN=token):
                return SharedUSSD.as_view()(request, token=token)

        if options["apply"]:
            response = preview()
            suffix = " Local registration changes were applied; no provider call was made."
        else:
            with transaction.atomic():
                response = preview()
                transaction.set_rollback(True)
            suffix = " Preview only; database changes were rolled back."
        result = json.loads(response.content)
        self.stdout.write(result.get("message", result.get("detail", "No response.")) + "\n" + suffix)
