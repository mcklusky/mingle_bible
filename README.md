# Mingle Bible

Mobile-first PWA for Young Single Adults in Ghana. Product docs live in `../Mingle Bible Docs`.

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

In dev, OTP codes are written to the server log instead of sent by SMS.

| Endpoint | Purpose |
|---|---|
| `POST /api/auth/otp/request/` `{phone}` | Send a 6-digit code (5/hour per phone, 30/hour per IP) |
| `POST /api/auth/otp/verify/` `{phone, code}` | Returns `access`, `refresh`, `is_new`, `user` |
| `POST /api/auth/refresh/` `{refresh}` | New access token (refresh rotates) |
| `GET/PATCH /api/me/` | Current user, roles, approval result; edit profile fields |
| `PUT /api/me/photo/` (multipart `photo`) | Profile photo, stored as 512 px WebP without EXIF |
| `POST /api/onboarding/` | One-time sign-up details: 18+ date of birth, terms, member/friend, ward, gathering place |
| `GET /api/org/regions/`, `stakes/?region=`, `wards/?stake=`, `gathering-places/?stake=` | Pickers |
| `GET /api/interests/` | Interest list |
| `GET /api/approvals/` | Pending members in the leader's scope (phones masked) |
| `POST /api/approvals/<user_id>/` `{decision, reason}` | Approve or reject (reason required to reject) |
| `/admin/` | Countries, regions, stakes, wards, gathering places, users, roles, audit log |
