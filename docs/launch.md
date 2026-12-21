# Launch checklist

The pilot runbook ([pilot.md](pilot.md)) covers setting up the server. This page lists what must be true before Mingle Bible opens beyond the test group. Items marked **Owner** need someone with accounts, money or authority; the code can't do them.

## Ready in the code

- Production settings refuse to start without `DJANGO_SECRET_KEY`. They force HTTPS, use secure cookies and HSTS (1 year), and pass `manage.py check --deploy` except for the two HSTS items below.
- Caddy adds browser hardening headers to every response. Uploaded media is served with a sandboxing Content-Security-Policy, so a file can only ever display as an image.
- Uploads are re-encoded to WebP with EXIF/GPS removed. There are per-IP throttles on login codes (30/hour), feedback (20/day) and event photo uploads (120/hour).
- Postgres, Redis, the `notify_tick` worker (reminders, suspension expiry), daily database dumps (14 kept) and `/api/health/` are all in `docker-compose.yml`.
- "Download my data" covers every table with personal data. Deleting an account anonymises the person and removes their posts' images, event photos, family tree, family history log, birthday wishes, connections and other personal rows (test: `accounts/tests_deletion.py`).
- Content reports, moderation, audit logs, blocks and suspensions cover posts, comments, messages and event photos.

## Before public launch

| | Item | Notes |
|---|---|---|
| **Owner** | Register with Ghana's Data Protection Commission | Required before processing members' personal data at scale. |
| **Owner** | Get the Terms and Privacy pages reviewed | They are drafts. The privacy page must mention the optional birthday sharing (decision 052) and the event photo albums (053). |
| **Owner** | Off-site backups | The `offsite` service copies dumps and media to S3 every 6 hours once a bucket and key are in `.env` (see `pilot.md`). **Restore one once** to prove it works. |
| **Owner** | Real organisation data | Stakes and districts are loaded (`load_ghana_units`, decision 055). Leaders still need to add each stake's wards and branches and its gathering place in `/admin/`, and assign leader roles. Delete the demo users and the test chat messages. |
| **Owner** | Login codes | Brevo (email) is set up for the pilot. For SMS logins, an approved mNotify sender ID is needed (see `api/sms.md`). |
| **Owner** | Web push | Generate VAPID keys, put them in `.env` and `./secrets/`, and test a notification on Android Chrome and iPhone (installed to the home screen). |
| **Owner** | AI study helper | Optional. Set `ANTHROPIC_API_KEY` to turn it on; it has never been tried against the live API. |
| Decide | HSTS for subdomains | Turn on `SECURE_HSTS_INCLUDE_SUBDOMAINS` (and preload) only if every subdomain of the domain is HTTPS. |
| Decide | Offline sign-in state | The short-lived access token is still kept in localStorage so the QR code works offline. Keep it, or remove it and accept that QR needs a connection. |
| Check | Caddyfile | Run `docker compose up` once on the server and confirm the site loads over HTTPS with the new headers (the file couldn't be validated on the dev machine). |
| Done | Slow phones | Checked on 2026-12-21 against a local production build with Chrome's Slow 3G preset (400 kbps, 2 s latency), first visit, empty cache. The login form shows at 4.9 s and responds at about 10 s; a number typed before then is now kept. After sign-in, home appears in 4.4 s. Learn takes 2.5 s, an assignment 4.4 s and the class calendar 2.4 s, each page 7–15 KB. A class page took 8.2 s, but only because the local test server used HTTP/1.1: its 6 data requests queued behind link prefetches for a free connection. The live site uses HTTP/2, which has no such queue, so expect about 4 s (the page, then its data in one round trip). My QR works offline. Still worth one try on a real low-end Android phone. |

## Known limits

- Media URLs are unguessable but not access-controlled. Anyone who has a photo link can open it, as with most social apps. Photos from private groups and ward-only events rely on that.
- Check-in needs a connection; check-in by name is the fallback.
- USSD and two-way SMS are built but untested with live providers (see `pilot.md`).
