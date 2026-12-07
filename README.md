# Mingle Bible

Mobile-first PWA for Young Single Adults in Ghana. Product docs live in `../Mingle Bible Docs`.

## Deploy (pilot)

`cp .env.example .env`, fill it in, `docker compose up -d --build`. Full steps, tester script and known limits: [docs/pilot.md](docs/pilot.md).

## Frontend (Next.js PWA)

```bash
cd frontend
npm install
npm run dev          # http://localhost:3000, proxies /api and /media to API_ORIGIN (default http://127.0.0.1:8000)
npm run lint && npm run build
```

For a quick local login, run `python manage.py migrate` then set `DJANGO_DEBUG=1` and run `python manage.py seed_demo` from `backend` (PowerShell: `$env:DJANGO_DEBUG = "1"`). This creates a stake, gathering place, events, groups and a leader (+233200000001). When no email or SMS provider is configured, local debug login requests show the generated code on the login page and skip the delivery quota. You can also run `python manage.py dev_otp +233200000001` to print a local code directly. Demo member: +233200000003. The service worker only registers in production builds (`npm run build && npm start`).

## Backend (Django + DRF)

```bash
cd backend
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
export DJANGO_DEBUG=1            # dev only; uses SQLite unless POSTGRES_DB is set
.venv/Scripts/python manage.py migrate
.venv/Scripts/python manage.py createsuperuser   # phone in E.164, e.g. +233241234567
.venv/Scripts/python manage.py runserver
.venv/Scripts/python manage.py test
```

The concurrency test only runs on Postgres: `POSTGRES_DB=... POSTGRES_HOST=... manage.py test`.

API details: [check-in](docs/api/check-in.md), [feed and moderation](docs/api/feed-and-moderation.md), [notifications](docs/api/notifications.md), [reports](docs/api/reports.md). Run `manage.py notify_tick` every minute to send notifications.

In dev, OTP codes are written to the server log when SMS credentials are missing, or through the console email backend when `OTP_CHANNEL=email` and no `EMAIL_HOST` is set. Configure mNotify SMS with `MNOTIFY_API_KEY` and an approved `MNOTIFY_SMS_SENDER`; see [SMS setup](docs/api/sms.md).

| Endpoint | Purpose |
|---|---|
| `POST /api/auth/otp/request/` `{phone, email?}` | Send a 6-digit code (5/hour per phone, 30/hour per IP). With `OTP_CHANNEL=email`, new users must give an email (400 on `email` otherwise); existing users always get it at their stored email. Returns `sent_to` (masked) |
| `POST /api/auth/otp/verify/` `{phone, code}` | Returns `access`, `is_new`, `user`; sets the rotating refresh token in an HttpOnly cookie |
| `POST /api/auth/refresh/` | New access token (refresh cookie rotates; accepts `{refresh}` once to migrate existing sessions) |
| `POST /api/auth/logout/` | Clears the refresh-token cookie |
| `GET/PATCH /api/me/` | Current user, roles, approval result; edit profile fields |
| `POST /api/me/reapply/` | Rejected pending member: resubmit application to scoped leaders |
| `GET/POST/DELETE /api/me/ward-change/` | View, request or cancel a ward transfer (destination leaders approve) |
| `GET/POST/DELETE /api/me/member-conversion/` | Friend: request or cancel member conversion (destination leaders approve) |
| `PUT /api/me/photo/` (multipart `photo`) | Profile photo, stored as 512 px WebP without EXIF |
| `POST /api/onboarding/` | One-time sign-up details: 18+ date of birth, terms, member/friend, ward, gathering place |
| `GET /api/org/regions/`, `stakes/?region=`, `wards/?stake=`, `gathering-places/?stake=` | Pickers |
| `GET /api/interests/` | Interest list |
| `GET /api/approvals/` | Pending members in the leader's scope (phones masked) |
| `POST /api/approvals/<user_id>/` `{decision, reason}` | Approve or reject (reason required to reject) |
| `GET /api/ward-changes/`, `POST /api/ward-changes/<id>/` | Review transfer requests for destination wards in the leader's scope |
| `GET /api/member-conversions/`, `POST /api/member-conversions/<id>/` | Review friend-to-member requests for destination wards in scope |
| `GET /api/events/` | Upcoming events I can see, 20 per page (`?from=&to=` YYYY-MM-DD, `?mine=1`, `?audience=ward\|stake\|gathering_place\|national`) |
| `POST /api/events/`, `PATCH /api/events/<id>/` | Create / edit (leaders, in scope; `status` draft or published) |
| `GET /api/events/audiences/` | Leader: audiences and gathering places the caller can create events for |
| `POST /api/events/<id>/cancel/`, `PUT .../cover/` | Cancel; upload cover image (1200 px WebP) |
| `POST /api/events/<id>/register/`, `.../unregister/` | Register (confirmed, pending or waitlist) / cancel |
| `GET /api/events/<id>/registrations/?status=` | Leader: who registered |
| `POST /api/events/<id>/registrations/<reg_id>/decision/` `{approve}` | Leader: approve or reject a pending registration |
| `GET/POST /api/me/qr/` | My QR payload / replace it (old code stops working) |
| `POST /api/events/<id>/check-in/` `{payload}` | Leader: check in by QR scan |
| `POST /api/events/<id>/walk-in/` `{payload}` | Leader: register and check in a QR-scanned walk-in when eligible and capacity allows |
| `POST /api/events/<id>/check-in/manual/` `{registration_id}`, `GET .../check-in/search/?q=` | Leader: manual check-in by name |
| `POST /api/feedback/` `{message}` | Any signed-in user: pilot feedback (20/day) |
| `POST /api/ussd/shared/<token>/` | mNotify shared USSD callback; disabled until `USSD_CALLBACK_TOKEN` is set. See [USSD setup](docs/api/ussd.md) |
| `python manage.py ussd_preview <phone> [menu-path]` | Preview USSD replies locally without provider credentials or network calls |
| `POST /api/sms/inbound/esms/` | eSMS Africa signed SMS keyword webhook. Configure with [two-way SMS setup](docs/api/sms-access.md) |
| `python manage.py sms_preview <phone> EVENTS` | Preview SMS replies locally without provider credentials or sending messages |
| `MNOTIFY_API_KEY`, `MNOTIFY_SMS_SENDER` | Outgoing SMS configuration for OTP and notification fallback. See [SMS setup](docs/api/sms.md) |
| `REDIS_URL` | Shared cache for request throttling in the Docker pilot stack |
| `GET /api/health/` | Public: 200 when API and database are up, plus Redis when configured |
| `/admin/` | Countries, regions, stakes, wards, gathering places, users, roles, audit log |
