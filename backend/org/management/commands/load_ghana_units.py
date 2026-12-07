"""Load Ghana's stakes and districts (org/data/ghana_units.py). Safe to run again: it adds what is missing,
fixes names, types and regions, and never deletes or deactivates anything."""

from django.core.management.base import BaseCommand
from django.db import transaction

from org.data.ghana_units import RENAMES, UNITS
from org.models import Country, Region, Stake


class Command(BaseCommand):
    help = "Create or update Ghana's regions, stakes and districts."

    @transaction.atomic
    def handle(self, *args, **opts):
        gh, _ = Country.objects.get_or_create(code="GH", defaults={"name": "Ghana"})
        for old, new in RENAMES.items():
            if not Stake.objects.filter(name=new).exists():
                Stake.objects.filter(name=old, region__country=gh).update(name=new)
        added = updated = 0
        for region_name, units in UNITS.items():
            region, _ = Region.objects.get_or_create(country=gh, name=region_name)
            for name, kind in units:
                stake = Stake.objects.filter(name=name, region__country=gh).first()
                if stake is None:
                    Stake.objects.create(region=region, name=name, type=kind)
                    added += 1
                elif (stake.region_id, stake.type) != (region.id, kind):
                    stake.region, stake.type = region, kind
                    stake.save(update_fields=["region", "type", "updated_at"])
                    updated += 1
        total = sum(len(u) for u in UNITS.values())
        self.stdout.write(self.style.SUCCESS(f"{total} stakes and districts: {added} added, {updated} updated."))
