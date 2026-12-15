"""load_wards: template out, filled sheet in (decision 066)."""
import tempfile
from io import StringIO
from pathlib import Path

from django.core.management import call_command
from django.test import TestCase
from openpyxl import load_workbook

from org.models import Country, Region, Stake, Ward


class WardImportTests(TestCase):
    def setUp(self):
        region = Region.objects.create(country=Country.objects.create(name="Ghana", code="GH"), name="Greater Accra")
        self.tema = Stake.objects.create(region=region, name="Tema Ghana Stake")
        Stake.objects.create(region=region, name="Madina Ghana Stake")
        self.dir = Path(tempfile.mkdtemp())

    def run_cmd(self, *args):
        out = StringIO()
        call_command("load_wards", *args, stdout=out)
        return out.getvalue()

    def fill(self, rows):
        path = self.dir / "wards.xlsx"
        self.run_cmd(str(path), "--template")
        book = load_workbook(path)
        sheet = book["Wards"]
        for row in rows:
            sheet.append(row)
        book.save(path)
        return path

    def test_template_lists_every_stake(self):
        path = self.fill([])
        names = [r[0] for r in load_workbook(path)["Wards"].iter_rows(min_row=2, values_only=True)]
        self.assertEqual(names, ["Madina Ghana Stake", "Tema Ghana Stake"])

    def test_loads_wards_under_their_stake_and_reports_problems(self):
        path = self.fill([
            ["Tema Ghana Stake", "Community 1 Ward", "ward"],
            ["tema ghana stake ", "Sakumono Branch", "Branch"],
            ["Nowhere Stake", "Lost Ward", "ward"],
            ["Tema Ghana Stake", "Odd Unit", "parish"],
        ])
        out = self.run_cmd(str(path))
        self.assertEqual(sorted(self.tema.wards.values_list("name", "type")),
                         [("Community 1 Ward", "ward"), ("Sakumono Branch", "branch")])
        self.assertIn("Row 6: no stake or district called 'Nowhere Stake'", out)
        self.assertIn("'parish' should be 'ward' or 'branch'", out)
        self.assertIn("2 wards and branches added, 0 already there, 2 rows need fixing", out)

        again = self.run_cmd(str(path))  # running twice adds nothing
        self.assertIn("0 wards and branches added, 2 already there", again)
        self.assertEqual(self.tema.wards.count(), 2)

    def test_dry_run_saves_nothing(self):
        path = self.fill([["Tema Ghana Stake", "Community 1 Ward", "ward"]])
        out = self.run_cmd(str(path), "--dry-run")
        self.assertIn("1 wards and branches would be added", out)
        self.assertFalse(Ward.objects.exists())
