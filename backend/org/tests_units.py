from io import StringIO

from django.test import TestCase


class GhanaUnitsTests(TestCase):
    def test_load_is_complete_and_repeatable(self):
        from django.core.management import call_command

        from org.data.ghana_units import UNITS
        from org.models import Country, Region, Stake

        gh = Country.objects.create(name="Ghana", code="GH")
        demo = Stake.objects.create(region=Region.objects.create(country=gh, name="Greater Accra"), name="Christiansborg")
        call_command("load_ghana_units", stdout=StringIO())
        call_command("load_ghana_units", stdout=StringIO())
        self.assertEqual(Stake.objects.count(), 46)
        self.assertEqual((Stake.objects.filter(type="stake").count(), Stake.objects.filter(type="district").count()), (32, 14))
        demo.refresh_from_db()
        self.assertEqual(demo.name, "Accra Ghana Christiansborg Stake")  # kept its id, so members and events stay linked
        self.assertEqual(Region.objects.count(), len(UNITS))
        self.assertEqual(Stake.objects.get(name="Accra Ghana Kasoa Stake").region.name, "Central")

    def test_pickers_only_offer_stakes_ready_to_join(self):
        from rest_framework.test import APIClient

        from accounts.models import User
        from org.models import Country, GatheringPlace, Region, Stake, Ward

        gh = Country.objects.create(name="Ghana", code="GH")
        accra, ashanti = (Region.objects.create(country=gh, name=n) for n in ("Greater Accra", "Ashanti"))
        ready = Stake.objects.create(region=accra, name="Ready")
        Ward.objects.create(stake=ready, name="Osu")
        GatheringPlace.objects.create(name="GP").stakes.add(ready)
        Stake.objects.create(region=accra, name="No wards yet")
        no_place = Stake.objects.create(region=ashanti, name="No gathering place")
        Ward.objects.create(stake=no_place, name="Bantama")
        c = APIClient()
        c.force_authenticate(User.objects.create_user("+233240009999"))
        names = lambda url: [x["name"] for x in c.get(url).json()]
        self.assertEqual(names("/api/org/regions/"), ["Greater Accra"])
        self.assertEqual(names(f"/api/org/stakes/?region={accra.id}"), ["Ready"])
        self.assertEqual(names("/api/org/stakes/"), ["Ready"])
