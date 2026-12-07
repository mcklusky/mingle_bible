# QR credential and check-in API

All endpoints need `Authorization: Bearer <access token>`. Times are ISO 8601 with offset.
Every response with an error has `detail` (a message safe to show the user).

## Personal QR credential

The QR payload is `mb1.<token>`: a random 192-bit token. It contains no name, phone, email or database id.
The app renders the payload as a QR image itself and caches it, so it shows offline.

### `GET /api/me/qr/`
Returns the caller's payload, creating it on first use. Repeated calls return the same payload.

`200 {"payload": "mb1.Q2h…"}`

### `POST /api/me/qr/`
Revokes the current code and issues a new one. The old code stops working immediately. Written to the audit log (`qr_regenerated`; the token is never logged).

`201 {"payload": "mb1.Xk…"}`

**Who:** only the caller's own credential; there is no endpoint that takes another user's id.
Onboarded users with status `active` or `limited` (friends). Errors: `401` not logged in; `403` not onboarded, `pending` or `suspended`.

## Check-in

**Who:** leaders who manage the event, with the same rules as editing it (docs/decisions.md 010):
ward rep (their ward's events), gathering place admin (their place's events), stake YSA leader (stake events and ward events in the stake), national admin (all). For anyone else, every check-in endpoint returns `404`, so events outside their area are not revealed.

**When:** the event must be `published`, and check-in is open from 2 hours before `starts_at` until 2 hours after `ends_at`.

**Who can be checked in:** a person with a `confirmed` registration for this event whose account is `active` or `limited`. `pending`, `rejected`, `waitlist` and `cancelled` registrations and suspended or deleted accounts are refused.

Leaders can also switch on **Register walk-ins at the door** in the scanner. A walk-in QR scan creates a confirmed registration and check-in together, only when the person can attend the event, capacity remains, and the event does not require approval or a pickup choice. The usual event time window and account checks still apply. Existing pending, waitlisted or rejected registrations are not bypassed. The API returns `walk_in: true` when it created a registration.

Each registration can be checked in once. Repeat scans or manual check-ins return `already_checked_in` and create nothing. Simultaneous scans are serialized by a lock on the event row, and backed by unique constraints on (registration) and (event, user). Successful check-ins are written to the audit log (`check_in_qr`, `check_in_manual`).

### `POST /api/events/<event_id>/check-in/`
Body: `{"payload": "mb1.…"}` (the scanned text)

### `POST /api/events/<event_id>/walk-in/`
Body: `{"payload": "mb1.…"}`. Leader-only. Registers and checks in an eligible person at the door, subject to the conditions above. Returns the same scan response with `walk_in` set to `true` when the new registration was created.

### `POST /api/events/<event_id>/check-in/manual/`
Body: `{"registration_id": "<uuid>"}` (from the search below)

### `GET /api/events/<event_id>/check-in/search/?q=<name>`
At least 2 characters; matches display, first or last name; up to 20 results. Returns all registrations (any status), so the organizer can see why someone can't be checked in.

`200 [{"registration_id": "…", "status": "confirmed", "member": {…}, "checked_in_at": null}]`

### Responses (scan and manual)

`member` = `{"id", "display_name", "photo", "membership_type", "ward"}`: enough to recognise the person at the door. No phone number.

| HTTP | `result` | Scanner colour (04-User-Flows) | Extra fields |
|---|---|---|---|
| 201 | `checked_in` | green | `member`, `checked_in_at`, `method` |
| 200 | `already_checked_in` | amber | `member`, `checked_in_at` (the first check-in), `method` |
| 400 | `invalid_qr` | red | not one of our codes, or a revoked code |
| 409 | `not_registered` | blue/red | `member` when known |
| 409 | `registration_not_confirmed` | red | `member`, `registration_status` |
| 409 | `member_not_eligible` | red | `member` (account suspended or deleted) |
| 409 | `event_not_open` | red | outside the window, or event not published |
| 409 | `event_not_available` | red | person cannot attend this event |
| 409 | `event_full` | red | no capacity remains for a walk-in |
| 409 | `walk_in_unavailable` | red | approval or pickup selection requires advance registration |
| 400 | (no `result`) | — | malformed body, e.g. `registration_id` not a uuid |
| 404 | — | — | event doesn't exist or the caller doesn't manage it |

Example:
```json
{"result": "checked_in", "detail": "Checked in.", "checked_in_at": "2026-12-12T17:02:11+00:00",
 "method": "qr", "member": {"id": "…", "display_name": "Ama", "photo": null, "membership_type": "member", "ward": "Osu"}}
```

`GET /api/events/<id>/registrations/` now also returns `checked_in_at` for each registration.
