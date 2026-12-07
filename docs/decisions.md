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
