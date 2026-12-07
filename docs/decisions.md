# Architecture Decisions

Short records of decisions that are not obvious from the code. Newest last.

## 001 — Phone-only login, no passwords (2026-12-07)
Users log in with phone + 6-digit OTP, then get JWTs (15 min access, 30 day rotating refresh). Staff can also have a password for `/admin/`.
OTP codes are stored as HMAC-SHA256 (keyed with `SECRET_KEY`), single use, 5 min expiry, 5 wrong attempts per code. Limits: 5 codes/hour per phone (DB), 30 requests/hour per IP (DRF throttle).
**Open:** the per-IP throttle uses Django's default in-process cache; switch to Redis before running more than one API process. SMS sending is a logging stub until a provider is chosen and tested.

## 002 — Phone numbers stored in E.164 (2026-12-07)
Input is normalized Ghana-first (`024…` → `+23324…`). Numbers starting with `+` are accepted from any country.

## 003 — SQLite fallback for local runs (2026-12-07)
Postgres is used when `POSTGRES_DB` is set (docker, staging, production). Without it the API runs on SQLite so a developer can start without Docker. Production must use Postgres.

## 004 — `Interest` lives in `accounts` (2026-12-07)
The data model lists it under community, but only profiles use it in R1, so it sits with the user model to avoid an early `community` app.

## 005 — Suspended users can still log in (2026-12-07)
Per the roles doc, suspension blocks posting and registering, not login. `User.is_active` is false only for `deleted`; feature permissions must check `status` themselves.

## 006 — Onboarding is one step, done once (2026-12-07)
`POST /api/onboarding/` takes age, terms, member/friend, ward, gathering place, inviter, names and interests together and can only run once. After it, `PATCH /api/me/` edits profile fields only; ward, gathering place and status are read-only there. Changing ward and friend → member conversion are not built yet (they need a re-approval rule).
Friends are not placed in a ward; any ward sent for a friend is ignored. Invite code = the inviter's user id.

## 007 — Rejected members stay `pending` (2026-12-07)
The account states have no "rejected", so a rejection is recorded as a `MemberApproval` and the user stays `pending`. `/api/me/` returns the latest decision and reason so the app can show it. Anyone with a past rejection is left out of the approval queue; re-applying is not built yet.

## 008 — Approval scope and 404s (2026-12-07)
Approvers: ward rep (ward), stake YSA leader (stake), national admin (country). A role only counts with its matching scope type and when the leader's own account is `active`. Members outside a leader's scope return 404, not 403, so their existence is not revealed. Every decision writes `moderation.AuditLog`.

## 009 — Profile photos re-encoded on upload (2026-12-07)
JPEG/PNG/WebP up to 5 MB, rotated upright, shrunk to 512 px and saved as WebP. Re-encoding strips EXIF, including GPS location.
