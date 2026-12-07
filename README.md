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

For a quick local login: `DJANGO_DEBUG=1 manage.py seed_demo` creates a stake, gathering place, event, groups and a leader (+233200000001); the OTP code appears in the Django log. It also adds a pending member (+233200000002), a member (+233200000003) and an event starting in 30 minutes for trying the scanner. The service worker only registers in production builds (`npm run build && npm start`).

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

In dev, OTP codes are written to the server log (SMS stub, or console email backend when `OTP_CHANNEL=email` and no `EMAIL_HOST`).

| Endpoint | Purpose |
|---|---|
| `POST /api/auth/otp/request/` `{phone, email?}` | Send a 6-digit code (5/hour per phone, 30/hour per IP). With `OTP_CHANNEL=email`, new users must give an email (400 on `email` otherwise); existing users always get it at their stored email. Returns `sent_to` (masked) |
| `POST /api/auth/otp/verify/` `{phone, code}` | Returns `access`, `refresh`, `is_new`, `user` |
| `POST /api/auth/refresh/` `{refresh}` | New access token (refresh rotates) |
| `GET/PATCH /api/me/` | Current user, roles, approval result; edit profile fields |
| `PUT /api/me/photo/` (multipart `photo`) | Profile photo, stored as 512 px WebP without EXIF |
| `POST /api/onboarding/` | One-time sign-up details: 18+ date of birth, terms, member/friend, ward, gathering place |
| `GET /api/org/regions/`, `stakes/?region=`, `wards/?stake=`, `gathering-places/?stake=` | Pickers |
| `GET /api/interests/` | Interest list |
| `GET /api/approvals/` | Pending members in the leader's scope (phones masked) |
| `POST /api/approvals/<user_id>/` `{decision, reason}` | Approve or reject (reason required to reject) |
| `GET /api/events/` | Upcoming events I can see, 20 per page (`?from=&to=` YYYY-MM-DD, `?mine=1`, `?audience=ward\|stake\|gathering_place\|national`) |
| `POST /api/events/`, `PATCH /api/events/<id>/` | Create / edit (leaders, in scope; `status` draft or published) |
| `GET /api/events/audiences/` | Leader: audiences and gathering places the caller can create events for |
| `POST /api/events/<id>/cancel/`, `PUT .../cover/` | Cancel; upload cover image (1200 px WebP) |
| `POST /api/events/<id>/register/`, `.../unregister/` | Register (confirmed, pending or waitlist) / cancel |
| `GET /api/events/<id>/registrations/?status=` | Leader: who registered |
| `POST /api/events/<id>/registrations/<reg_id>/decision/` `{approve}` | Leader: approve or reject a pending registration |
| `GET/POST /api/me/qr/` | My QR payload / replace it (old code stops working) |
| `POST /api/events/<id>/check-in/` `{payload}` | Leader: check in by QR scan |
| `POST /api/events/<id>/check-in/manual/` `{registration_id}`, `GET .../check-in/search/?q=` | Leader: manual check-in by name |
| `POST /api/feedback/` `{message}` | Any signed-in user: pilot feedback (20/day) |
| `GET /api/health/` | Public: 200 when API and database are up |
| `/admin/` | Countries, regions, stakes, wards, gathering places, users, roles, audit log |
