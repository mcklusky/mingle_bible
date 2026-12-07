import secrets
from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from accounts import otp
from accounts.models import OTPCode, User


class Command(BaseCommand):
    help = "Create a local-only login code and print it without sending a message."

    def add_arguments(self, parser):
        parser.add_argument("phone", help="Account phone number, e.g. +233200000001")

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("dev_otp only runs with DJANGO_DEBUG=1.")
        try:
            phone = otp.normalize_phone(options["phone"])
        except otp.OTPError as exc:
            raise CommandError(str(exc)) from None
        if not User.objects.filter(phone=phone).exists():
            raise CommandError(f"No account exists for {phone}. Run seed_demo or create the account first.")

        now = timezone.now()
        # Make the printed code the only current one for this account, without sending or counting a request.
        OTPCode.objects.filter(phone=phone, used_at__isnull=True).update(used_at=now, updated_at=now)
        code = f"{secrets.randbelow(10**6):06d}"
        OTPCode.objects.create(
            phone=phone,
            code_hash=otp._hash(phone, code),
            expires_at=now + timedelta(minutes=30),
        )
        self.stdout.write(self.style.SUCCESS(f"Local login code for {phone}: {code} (expires in 30 minutes; not sent)"))
