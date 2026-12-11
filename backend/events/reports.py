"""Event attendance numbers and CSV export for leaders (MVP 2.6)."""
import csv
from collections import Counter
from pathlib import Path

from django.utils import timezone

from accounts.models import User

from .models import CheckIn, Registration

R = Registration.Status
MEMBER, FRIEND = User.Membership.MEMBER, User.Membership.FRIEND


def event_report(event):
    regs = list(event.registrations.select_related("user__ward__stake", "check_in"))
    by_status = Counter(r.status for r in regs)
    confirmed = [r for r in regs if r.status == R.CONFIRMED]
    attended = [r for r in regs if hasattr(r, "check_in")]

    def split(rows):
        c = Counter(r.user.membership_type for r in rows)
        return {"members": c[MEMBER], "friends": c[FRIEND]}

    wards = {}
    for r in confirmed + [r for r in attended if r.status != R.CONFIRMED]:
        ward = r.user.ward
        key = ward.id if ward else None
        row = wards.setdefault(key, {
            "ward": ward.name if ward else None,  # None = friends (no ward)
            "stake": ward.stake.name if ward else None,
            "confirmed": 0, "checked_in": 0,
        })
        row["confirmed"] += r.status == R.CONFIRMED
        row["checked_in"] += hasattr(r, "check_in")

    return {
        "event": {"id": str(event.id), "title": event.title, "starts_at": event.starts_at, "status": event.status,
                  "capacity": event.capacity},
        "registrations": {s: by_status[s] for s in R.values},
        "confirmed": split(confirmed),
        "checked_in": {**split(attended), "total": len(attended),
                       "qr": sum(r.check_in.method == CheckIn.Method.QR for r in attended),
                       "manual": sum(r.check_in.method == CheckIn.Method.MANUAL for r in attended)},
        "attendance_rate": round(len(attended) / len(confirmed), 3) if confirmed else None,
        "by_ward": sorted(wards.values(), key=lambda w: (w["ward"] is None, w["stake"] or "", w["ward"] or "")),
    }


CSV_COLUMNS = ["Name", "Member or friend", "Ward", "Stake", "Registration", "Checked in at", "Check-in method", "Pickup point", "Payment", "Phone"]


def safe_cell(value):
    """Stop spreadsheet formula injection: a name like '=HYPERLINK(...)' must stay text in Excel/Sheets."""
    text = "" if value is None else str(value)
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def write_attendance_csv(event, out):
    w = csv.writer(out)
    w.writerow(CSV_COLUMNS)
    regs = event.registrations.select_related("user__ward__stake", "check_in", "payment").order_by("user__display_name")
    for r in regs:
        u, ci = r.user, getattr(r, "check_in", None)
        w.writerow([safe_cell(v) for v in (
            u.display_name or f"{u.first_name} {u.last_name}".strip(),
            u.membership_type,
            u.ward.name if u.ward else "",
            u.ward.stake.name if u.ward else "",
            r.status,
            timezone.localtime(ci.checked_in_at).strftime("%Y-%m-%d %H:%M") if ci else "",
            ci.method if ci else "",
            r.pickup_point,
            f"{r.payment.status} ({r.payment.method}{' ' + r.payment.reference if r.payment.reference else ''})" if hasattr(r, "payment") else "",
            u.phone if u.privacy_show_phone else "",  # same rule as the registrations list (decision 011)
        )])
    return regs.count()


def write_attendance_xlsx(event, out):
    """Write a print-friendly attendance workbook with Mingle Bible and Church branding."""
    from openpyxl import Workbook
    from openpyxl.drawing.image import Image as XLImage
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

    wb = Workbook()
    ws = wb.active
    ws.title = "Attendance"
    ws.sheet_view.showGridLines = False
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.sheet_properties.tabColor = "F0782B"

    brand_dir = Path(__file__).resolve().parent.parent / "static" / "brand"
    mingle = XLImage(str(brand_dir / "mingle-bible-logo.webp"))
    mingle_ratio = mingle.width / mingle.height
    mingle.height = 58
    mingle.width = round(mingle.height * mingle_ratio)
    church = XLImage(str(brand_dir / "church-symbol-blue.png"))
    church_ratio = church.width / church.height
    church.height = 58
    church.width = round(church.height * church_ratio)
    ws.add_image(mingle, "A1")
    ws.add_image(church, "B1")
    ws.row_dimensions[1].height = 68

    navy = "14233D"
    ws.merge_cells("A3:J3")
    ws["A3"] = "EVENT ATTENDANCE"
    ws["A3"].font = Font(name="Aptos", size=16, bold=True, color=navy)
    ws["A3"].alignment = Alignment(vertical="center")
    ws.row_dimensions[3].height = 26
    ws.merge_cells("A4:J4")
    ws["A4"] = event.title
    ws["A4"].font = Font(name="Aptos", size=12, bold=True, color=navy)
    ws.merge_cells("A5:J5")
    when = timezone.localtime(event.starts_at).strftime("%A, %d %B %Y · %H:%M")
    venue = event.venue_name or event.gathering_place.name
    ws["A5"] = f"{when} · {venue}"
    ws["A5"].font = Font(name="Aptos", size=10, color="52627A")

    header_row = 7
    for col, value in enumerate(CSV_COLUMNS, start=1):
        cell = ws.cell(row=header_row, column=col, value=value)
        cell.fill = PatternFill("solid", fgColor=navy)
        cell.font = Font(name="Aptos", size=10, bold=True, color="FFFFFF")
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    ws.row_dimensions[header_row].height = 32

    regs = event.registrations.select_related("user__ward__stake", "check_in", "payment").order_by("user__display_name")
    for row_number, r in enumerate(regs, start=header_row + 1):
        u, ci = r.user, getattr(r, "check_in", None)
        values = (
            u.display_name or f"{u.first_name} {u.last_name}".strip(),
            u.membership_type,
            u.ward.name if u.ward else "",
            u.ward.stake.name if u.ward else "",
            r.status,
            timezone.localtime(ci.checked_in_at).strftime("%Y-%m-%d %H:%M") if ci else "",
            ci.method if ci else "",
            r.pickup_point,
            f"{r.payment.status} ({r.payment.method}{' ' + r.payment.reference if r.payment.reference else ''})" if hasattr(r, "payment") else "",
            u.phone if u.privacy_show_phone else "",
        )
        fill = "F2F5F9" if row_number % 2 == 0 else "FFFFFF"
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row=row_number, column=col, value=safe_cell(value))
            cell.fill = PatternFill("solid", fgColor=fill)
            cell.font = Font(name="Aptos", size=10, color="17253D")
            cell.alignment = Alignment(vertical="center", wrap_text=col in (1, 9))
            cell.border = Border(bottom=Side(style="hair", color="D8E0EA"))
        ws.row_dimensions[row_number].height = 22

    widths = [26, 18, 22, 22, 16, 21, 17, 20, 34, 20]
    for col, width in enumerate(widths, start=1):
        ws.column_dimensions[chr(64 + col)].width = width
    last_row = header_row + regs.count()
    ws.freeze_panes = "A8"
    ws.auto_filter.ref = f"A{header_row}:J{last_row}"
    ws.print_title_rows = f"1:{header_row}"
    ws.print_area = f"A1:J{last_row}"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.page_margins.left = 0.25
    ws.page_margins.right = 0.25
    ws.page_margins.top = 0.45
    ws.page_margins.bottom = 0.45

    wb.save(out)
    return regs.count()
