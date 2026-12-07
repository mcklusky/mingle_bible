# Notifications API

| Method | Path | Notes |
|---|---|---|
| GET | `/api/notifications/` | mine, newest first, cursor pages of 30, plus `unread` count. Item: `{id, type, title, body, link, read_at, created_at}`; `link` is a frontend path |
| POST | `/api/notifications/read/` | `{ids: [...]}` (max 100) or `{all: true}` → `{marked}`. Other users' ids are ignored; bad ids `400` |
| GET | `/api/notifications/push/` | `{public_key}` (VAPID application server key, `null` when push is off) for `pushManager.subscribe` |
| POST | `/api/notifications/push/` | the browser's `PushSubscription.toJSON()`: `{endpoint (https), keys: {p256dh, auth}}` → `201`. If another account used this browser before, the subscription moves to the caller |
| DELETE | `/api/notifications/push/` | `{endpoint}` → `204` (only the caller's own) |

Push payload: `{"title", "body", "link"}`.

## What sends what
| Type | To | SMS fallback |
|---|---|---|
| `member_approved` / `member_rejected` | the member | no |
| `registration` | registrant, when a leader decides or they move off the waitlist | no |
| `event_cancelled` | everyone pending/confirmed/waitlisted | yes |
| `event_reminder` | confirmed registrants, 24 h and 2 h before (only the 2 h one if the event is closer than that) | yes |
| `announcement` | everyone reachable in the feed (home gathering place, ward, stake or group), except the author | no |
| `comment` | post author (not for own comments) | no |
| `content_hidden` / `report_outcome` | author of hidden content; reporters when content is hidden or the report dismissed | no |

"SMS fallback" = an SMS goes only if no push reached the person and the person has enabled event texts in Profile. This preference is off by default and applies to event reminders and cancellations only. It does not affect login OTP messages.

## Running delivery
Notifications are stored first, then delivered by `python manage.py notify_tick`, which also queues due reminders. Run it every minute (cron or a scheduled task). Overlapping runs are safe on Postgres (rows are locked with SKIP LOCKED).
Push needs `VAPID_PRIVATE_KEY` (path to the key file from `vapid --gen`), `VAPID_PUBLIC_KEY` (`vapid --applicationServerKey`) and `VAPID_SUBJECT` (`mailto:` of the operator).
