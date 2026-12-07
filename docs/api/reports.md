# Reports API

Who: leaders who manage the event (same rules as editing it). Anyone else gets `404`.

## `GET /api/events/<id>/report/`
```json
{
  "event": {"id", "title", "starts_at", "status", "capacity"},
  "registrations": {"pending": 1, "confirmed": 3, "rejected": 0, "cancelled": 0, "waitlist": 1},
  "confirmed": {"members": 2, "friends": 1},
  "checked_in": {"members": 1, "friends": 1, "total": 2, "qr": 1, "manual": 1},
  "attendance_rate": 0.667,
  "by_ward": [{"ward": "Osu", "stake": "Christiansborg", "confirmed": 1, "checked_in": 1},
              {"ward": null, "stake": null, "confirmed": 1, "checked_in": 1}]
}
```
`attendance_rate` = checked in ÷ confirmed (`null` with no confirmed registrations). In `by_ward`, `ward: null` is friends (they have no ward); wards are sorted by stake then name, friends last.

## `GET /api/events/<id>/export/`
CSV download (`attendance-<title>-<date>.csv`, UTF-8 with BOM for Excel), one row per registration of any status:
`Name, Member or friend, Ward, Stake, Registration, Checked in at (local time), Check-in method, Phone`.
Phone is filled only for people who turned on "show my phone". Cells starting with `= + - @` get a leading `'` so spreadsheets treat them as text (this includes phone numbers). Each export is written to the audit log.

## `GET /api/reports/events/?from=YYYY-MM-DD&to=YYYY-MM-DD`
Events the caller manages (default: 90 days back to 30 days ahead; newest first; max 200):
`[{id, title, starts_at, status, audience_scope, confirmed, checked_in, attendance_rate}]`. `to` before `from`: `400`.
