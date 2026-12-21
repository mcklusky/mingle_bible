# Pilot runbook (R1, Christiansborg)

## 1. Server

One Linux server (AWS Lightsail, 4 GB) with Docker. Point the domain's DNS A record at it and open ports 80 and 443.

```bash
git clone <repo> mingle_bible && cd mingle_bible
cp .env.example .env        # fill in DOMAIN, FRONTEND_URL, DJANGO_ALLOWED_HOSTS, secret key, DB password
docker compose up -d --build
docker compose exec api python manage.py createsuperuser   # phone in E.164
```

Caddy gets the HTTPS certificate on its own. Services: `db` (Postgres 16), `redis` (shared request-throttle cache), `api` (Django + gunicorn, runs migrations on start), `worker` (`notify_tick` every minute), `frontend` (Next.js), `caddy` (HTTPS, static and media files), `backup` (daily `pg_dump` into `./backups`, keeps 14), `offsite` (every 6 hours copies `./backups`, uploaded media and private hand-in files to S3; idles until a bucket is set). Hand-in files are in the `private` volume, which Caddy never serves.

Update: `git pull && docker compose up -d --build`.
Restore a backup: `gunzip -c backups/db-YYYY-MM-DD.sql.gz | docker compose exec -T db psql -U $POSTGRES_USER $POSTGRES_DB` (into an empty database).

Off-site copies: create a private S3 bucket (Block Public Access on), and an IAM user whose only policy allows `s3:ListBucket` on the bucket and `s3:GetObject`/`s3:PutObject` on `bucket/*`. Put `BACKUP_S3_BUCKET`, `BACKUP_AWS_REGION`, `BACKUP_AWS_ACCESS_KEY_ID` and `BACKUP_AWS_SECRET_ACCESS_KEY` in `.env`, run `docker compose up -d offsite`, and check `docker compose logs offsite` says `offsite ok`. **Required:** add an S3 lifecycle rule that expires `db/` after 90 days. The privacy page promises deleted accounts leave backups within 90 days. Media is mirrored with `--delete`, so deleted photos leave the bucket at the next sync. Restore from S3: `docker compose run --rm -v ./restore:/restore --entrypoint aws offsite s3 cp s3://BUCKET/db/db-YYYY-MM-DD.sql.gz /restore/`, then run the restore command above on `restore/db-YYYY-MM-DD.sql.gz`.

The Django admin home (`/admin/`) summarizes pending members, ward changes, friend-to-member requests, open reports, pilot feedback and upcoming published events. Request records are read-only there; scoped leaders process membership requests in the app. Admin account and role changes are audited; hard deletion of accounts is disabled so staff use the account anonymization workflow instead.

Monitoring: point an uptime monitor (e.g. a free one) at `https://DOMAIN/api/health/`; it returns 200 when the API and database are up, plus Redis when configured, and 503 when a required dependency is unavailable. The response does not expose dependency details.

## 2. Before testers arrive

**USSD is optional and disabled by default.** Provision a shared code and callback with mNotify, set `USSD_CALLBACK_TOKEN` to a random secret and `USSD_SERVICE_CODE` to the assigned code, then configure `https://DOMAIN/api/ussd/shared/<token>/` as the callback. Follow [USSD setup](api/ussd.md) and test on the assigned code before inviting testers; no sandbox is available.

**Two-way SMS is optional and disabled until configured.** The eSMS Africa handler supports event lookup and registration by SMS. Requesting a Ghana keyword currently incurs a published USD 100 setup fee and USD 50 monthly fee, plus message charges after approval. Do not request a keyword until the live price and pilot budget have been reviewed. Configure the signed webhook as described in [Two-way SMS setup](api/sms-access.md); use the eSMS sandbox before live traffic.

- **Login codes by email (Brevo) for the pilot.** In Brevo: verify a sender address, then copy the SMTP login and key (SMTP & API → SMTP) into `.env` (`EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL` = the verified sender). New users enter phone + email once; after that the code always goes to the email stored on the account. Accounts created in `/admin/` need an email filled in, or they can't log in. Brevo's free plan allows 300 emails a day. Send yourself a code before testers arrive and check it isn't in spam.
- To switch login codes or SMS fallbacks to mNotify, configure `MNOTIFY_API_KEY`, an approved `MNOTIFY_SMS_SENDER`, and `OTP_CHANNEL=sms` as described in [SMS setup](api/sms.md). Test with a small, authorized recipient list before changing the pilot channel.
- Run `docker compose exec api python manage.py load_ghana_units` to load all 46 Ghana stakes and districts (safe to run again). Then in `/admin/` → Org → Stakes, open each stake that is joining and type its wards and branches; add the gathering place and tick the stakes it serves; give leaders their roles (gathering place admin, stake leader, moderator). A stake only appears in sign-up once it has a ward and a gathering place.
- Leaders create the first 3 real events.
- Set the off-site bucket (see above) and test a restore from S3 once.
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

- During the email pilot phone numbers are not verified, and the login screen shows whether a phone number is already registered. SMS login codes require a provider-approved OTP sender ID.
- Check-in needs a connection; check-in by name is the fallback.
- Expired suspensions are lifted by `notify_tick`; keep the worker scheduled every minute for automatic expiry and the return-to-normal notification.
- The deployed per-IP OTP throttle uses Redis shared across Gunicorn workers. Local development without `REDIS_URL` uses process-local cache.
- The short-lived access token remains in localStorage to preserve offline startup and QR display. The rotating refresh token is kept in an HttpOnly cookie; remove the remaining localStorage access token before public launch if the app no longer needs offline auth state.
- Web push needs VAPID keys in `.env` and `./secrets/private_key.pem`; not yet tested end to end.
