"""Demo data for local development: one stake, wards, a gathering place, a leader, an event and groups."""

from datetime import date, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from accounts.models import Interest, RoleAssignment, User
from community.models import Group
from events.models import Event
from org.models import Country, GatheringPlace, Region, Stake, Ward

LEADER_PHONE = "+233200000001"


class Command(BaseCommand):
    help = "Create demo data (DEBUG only). Safe to run twice."

    def handle(self, *args, **opts):
        if not settings.DEBUG:
            raise CommandError("seed_demo only runs with DEBUG on.")
        gh, _ = Country.objects.get_or_create(code="GH", defaults={"name": "Ghana"})
        region, _ = Region.objects.get_or_create(country=gh, name="Greater Accra")
        stake, _ = Stake.objects.get_or_create(region=region, name="Christiansborg")
        osu, _ = Ward.objects.get_or_create(stake=stake, name="Osu")
        Ward.objects.get_or_create(stake=stake, name="Labadi")
        gp, _ = GatheringPlace.objects.get_or_create(name="Christiansborg Gathering Place", defaults={"address": "Osu, Accra"})
        gp.stakes.add(stake)
        for name in ["Choir", "Football", "Mission prep", "Family history", "Careers"]:
            Interest.objects.get_or_create(name=name)

        leader, created = User.objects.get_or_create(phone=LEADER_PHONE, defaults=dict(
            first_name="Ama", last_name="Mensah", display_name="Ama Mensah", status=User.Status.ACTIVE,
            membership_type="member", ward=osu, home_gathering_place=gp, date_of_birth=date(1998, 4, 2),
            terms_accepted_at=timezone.now(),
        ))
        RoleAssignment.objects.get_or_create(user=leader, role="gp_admin", scope_type="gathering_place", scope_id=gp.id)

        start = (timezone.now() + timedelta(days=5)).replace(hour=16, minute=0, second=0, microsecond=0)
        Event.objects.get_or_create(title="YSA Games Night", gathering_place=gp, defaults=dict(
            description="Board games, snacks and new friends.", audience_scope="stake", audience_scope_id=stake.id,
            starts_at=start, ends_at=start + timedelta(hours=3), venue_name="Gathering place hall", capacity=40,
            status=Event.Status.PUBLISHED, created_by=leader, cost_text="Free",
        ))
        for name, about in [("Choir", "Sing with us on Sundays."), ("Football", "Saturday morning games.")]:
            Group.objects.get_or_create(gathering_place=gp, name=name, defaults={"description": about, "created_by": leader})

        self.stdout.write(self.style.SUCCESS(f"Demo data ready. Leader login: {LEADER_PHONE} (code is printed in the server log)."))
