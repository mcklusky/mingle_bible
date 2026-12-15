"""Wards and branches from a spreadsheet filled in by stake clerks (decision 066).

  manage.py load_wards --template wards.xlsx   # write the sheet, one row per stake already filled in
  manage.py load_wards wards.xlsx --dry-run    # check a filled sheet without saving
  manage.py load_wards wards.xlsx              # add the wards

Safe to run again: a ward that already exists under its stake is skipped, and nothing is ever deleted."""

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from openpyxl import Workbook, load_workbook
from openpyxl.worksheet.datavalidation import DataValidation

from org.models import Stake, Ward

HEADERS = ["Stake or district", "Ward or branch name", "Ward or branch"]


class Command(BaseCommand):
    help = "Write the wards spreadsheet template, or load wards and branches from a filled one."

    def add_arguments(self, parser):
        parser.add_argument("path", help="The .xlsx file to read, or to write with --template.")
        parser.add_argument("--template", action="store_true", help="Write an empty template instead of loading.")
        parser.add_argument("--dry-run", action="store_true", help="Check the file and report, but save nothing.")

    def handle(self, path, template, dry_run, **opts):
        if template:
            return self.write_template(path)
        try:
            rows = list(load_workbook(path, read_only=True).worksheets[0].iter_rows(min_row=2, values_only=True))
        except Exception as exc:
            raise CommandError(f"Could not read {path}: {exc}") from None
        added, skipped, problems = self.load(rows, dry_run)
        for problem in problems:
            self.stdout.write(self.style.WARNING(problem))
        verb = "would be added" if dry_run else "added"
        self.stdout.write(self.style.SUCCESS(f"{added} wards and branches {verb}, {skipped} already there, {len(problems)} rows need fixing."))

    @transaction.atomic
    def load(self, rows, dry_run):
        stakes = {s.name.casefold(): s for s in Stake.objects.all()}
        added = skipped = 0
        problems = []
        for number, row in enumerate(rows, start=2):
            stake_name, ward_name, kind = (str(v).strip() if v is not None else "" for v in (list(row) + [None] * 3)[:3])
            if not ward_name:
                continue  # stake rows nobody filled in yet
            stake = stakes.get(stake_name.casefold())
            if stake is None:
                problems.append(f"Row {number}: no stake or district called '{stake_name}'.")
                continue
            kind = (kind or "ward").casefold()
            if kind not in Ward.Type.values:
                problems.append(f"Row {number}: '{kind}' should be 'ward' or 'branch'.")
                continue
            if stake.wards.filter(name__iexact=ward_name).exists():
                skipped += 1
                continue
            Ward.objects.create(stake=stake, name=ward_name, type=kind)
            added += 1
        if dry_run:
            transaction.set_rollback(True)
        return added, skipped, problems

    def write_template(self, path):
        stakes = list(Stake.objects.filter(is_active=True).order_by("name").values_list("name", flat=True))
        if not stakes:
            raise CommandError("No stakes yet. Run load_ghana_units first.")
        book = Workbook()
        sheet = book.active
        sheet.title = "Wards"
        sheet.append(HEADERS)
        for name in stakes:
            sheet.append([name, "", "ward"])
        lists = book.create_sheet("Lists")
        for i, name in enumerate(stakes, start=1):
            lists.cell(row=i, column=1, value=name)
        lists.sheet_state = "hidden"
        last = 2000
        stake_pick = DataValidation(type="list", formula1=f"=Lists!$A$1:$A${len(stakes)}", allow_blank=True)
        kind_pick = DataValidation(type="list", formula1='"ward,branch"', allow_blank=True)
        sheet.add_data_validation(stake_pick)
        sheet.add_data_validation(kind_pick)
        stake_pick.add(f"A2:A{last}")
        kind_pick.add(f"C2:C{last}")
        for column, width in zip("ABC", (42, 36, 18)):
            sheet.column_dimensions[column].width = width
        sheet.freeze_panes = "A2"
        book.save(path)
        self.stdout.write(self.style.SUCCESS(f"Template with {len(stakes)} stakes written to {path}."))
