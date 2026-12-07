# Pilot runbook (R1, Christiansborg)

## 1. Server

One Linux server (AWS Lightsail, 4 GB) with Docker. Point the domain's DNS A record at it and open ports 80 and 443.

```bash
git clone <repo> mingle_bible && cd mingle_bible
cp .env.example .env        # fill in DOMAIN, FRONTEND_URL, DJANGO_ALLOWED_HOSTS, secret key, DB password
docker compose up -d --build
docker compose exec api python manage.py createsuperuser   # phone in E.164
```

Caddy gets the HTTPS certificate on its own. Services: `db` (Postgres 16), `api` (Django + gunicorn, runs migrations on start), `worker` (`notify_tick` every minute), `frontend` (Next.js), `caddy` (HTTPS, static and media files), `backup` (daily `pg_dump` into `./backups`, keeps 14).

Update: `git pull && docker compose up -d --build`.
Restore a backup: `gunzip -c backups/db-YYYY-MM-DD.sql.gz | docker compose exec -T db psql -U $POSTGRES_USER $POSTGRES_DB` (into an empty database).

Monitoring: point an uptime monitor (e.g. a free one) at `https://DOMAIN/api/health/`; it returns 200 when the API and database are up, 503 when the database is not.

## 2. Before testers arrive

- **SMS provider (blocker).** `backend/common/sms.py` only writes codes to the API log. Until a provider (Hubtel, Arkesel or mNotify) is chosen, funded, wired in and tested, codes can only be read with `docker compose logs api | grep "SMS to"`. That is acceptable for a closed tester group only.
- In `/admin/`: enter the region, stake, wards and gathering place; give leaders their roles (gathering place admin, stake leader, moderator).
- Leaders create the first 3 real events.
- Copy `./backups` off the server (S3 or similar) and test a restore once.
- Terms and privacy pages are drafts: get them reviewed before public launch.

## 3. Tester script (10–15 YSA, 1–2 weeks)

Ask each tester to do these on their own phone and to use **Profile → Send feedback** for anything odd:

1. Sign up with phone number, fill in profile, get approved by a leader.
2. Add the app to the home screen.
3. Post in the feed, comment, react, report a test post.
4. Join a group and post in it.
5. Register for an event; open My QR with mobile data off.
6. At the event, get scanned in by a leader.
7. Turn on notifications and check the event reminder arrives.

Leaders additionally: approve members, create and edit an event, scan QR codes on a real phone (Android Chrome and iPhone Safari), check people in by name, download the CSV, hide a post and warn a test account.

Feedback is in `/admin/` → Moderation → Feedback.

## 4. Known limits going into the pilot

- No real SMS yet (see above).
- Check-in needs a connection; check-in by name is the fallback.
- Suspensions don't end on their own.
- Per-IP OTP throttle is per gunicorn worker (in-memory cache); add Redis before a public launch.
- Refresh tokens are in localStorage; move to httpOnly cookies before public launch.
- Web push needs VAPID keys in `.env` and `./secrets/private_key.pem`; not yet tested end to end.
