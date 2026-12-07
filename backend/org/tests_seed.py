from io import StringIO
from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings

from events.models import Event


class SeedDemoTests(TestCase):
    @override_settings(DEBUG=False)
    def test_refuses_without_debug(self):
        with self.assertRaises(CommandError):
            call_command("seed_demo")

    @override_settings(DEBUG=True)
    def test_runs_twice_without_duplicates(self):
        call_command("seed_demo", stdout=StringIO())
        call_command("seed_demo", stdout=StringIO())
        self.assertEqual(Event.objects.count(), 4)
