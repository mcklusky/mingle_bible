"""Event attendance numbers and CSV export for leaders (MVP 2.6)."""
import csv
from collections import Counter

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
