# Architecture Decisions

Short records of decisions that are not obvious from the code. Newest last.

## 001 — Phone-only login, no passwords (2026-12-07)
Users log in with phone + 6-digit OTP, then get JWTs (15 min access, 30 day rotating refresh). Staff can also have a password for `/admin/`.
OTP codes are stored as HMAC-SHA256 (keyed with `SECRET_KEY`), single use, 5 min expiry, 5 wrong attempts per code. Limits: 5 codes/hour per phone (DB), 30 requests/hour per IP (DRF throttle).
**Open:** the deployed pilot uses Redis for shared per-IP throttling; local development falls back to in-process cache. The pilot stack trusts one reverse proxy for client-IP throttling. SMS can use mNotify when an approved sender and credentials are configured; email remains the pilot channel until real delivery is confirmed (decision 035).

## 002 — Phone numbers stored in E.164 (2026-12-07)
Input is normalized Ghana-first (`024…` → `+23324…`). Numbers starting with `+` are accepted from any country.

## 003 — SQLite fallback for local runs (2026-12-07)
Postgres is used when `POSTGRES_DB` is set (docker, staging, production). Without it the API runs on SQLite so a developer can start without Docker. Production must use Postgres.

## 004 — `Interest` lives in `accounts` (2026-12-07)
The data model lists it under community, but only profiles use it in R1, so it sits with the user model to avoid an early `community` app.

## 005 — Suspended users can still log in (2026-12-07)
Per the roles doc, suspension blocks posting and registering, not login. `User.is_active` is false only for `deleted`; feature permissions must check `status` themselves.

## 006 — Onboarding is one step, done once (2026-12-07)
`POST /api/onboarding/` takes age, terms, member/friend, ward, gathering place, inviter, names and interests together and can only run once. After it, `PATCH /api/me/` edits profile fields only; ward, gathering place and status are read-only there. Active members without leader roles request a ward transfer with `POST /api/me/ward-change/`; a leader scoped to the destination ward approves before placement changes. Friends can request member conversion with `POST /api/me/member-conversion/`; the same destination-ward approval is required before member access begins. Leader transfers need platform-admin coordination so scoped roles aren't left behind.
Friends are not placed in a ward; any ward sent for a friend is ignored. Invite code = the inviter's user id.

## 007 — Rejected members stay `pending` (2026-12-07)
The account states have no "rejected", so a rejection is recorded as a `MemberApproval` and the user stays `pending`. `/api/me/` returns the latest decision and reason so the app can show it. A rejected member can resubmit through `POST /api/me/reapply/`; an `applied` history entry makes them visible in the same scoped approval queue again, without erasing the old decision.

## 008 — Approval scope and 404s (2026-12-07)
Approvers: ward rep (ward), stake YSA leader (stake), national admin (country). A role only counts with its matching scope type and when the leader's own account is `active`. Members outside a leader's scope return 404, not 403, so their existence is not revealed. Every decision writes `moderation.AuditLog`.

## 009 — Profile photos re-encoded on upload (2026-12-07)
JPEG/PNG/WebP up to 5 MB, rotated upright, shrunk to 512 px and saved as WebP. Re-encoding strips EXIF, including GPS location.

## 010 — Event visibility and management scope (2026-12-07)
Public events = audience `gathering_place` or `national`. Ward and stake events are seen only by members of that ward/stake (not while `pending`). Friends see public events marked `friends_welcome`. Drafts are seen only by managers. Users must finish onboarding to use events.
Managers: ward rep (ward events of their ward), GP admin (gathering-place events of their place), stake YSA leader (stake events and ward events in their stake), national admin (everything in the country, including `national`). `rules.managed_audiences` is the single source for both "can I create this audience" and "which events can I edit", so the two can't drift. Events outside scope return 404.
The hosting `gathering_place` is not tied to the creator's scope; only the audience is.

## 011 — Registration rules (2026-12-07)
One row per user per event, reused if they cancel and come back. Closes at `registration_deadline`, else at `starts_at`. `pending` and `suspended` users can't register; friends (`limited`) can.
Capacity counts `confirmed` only. When full, new and newly approved registrations go to `waitlist`; when a confirmed person cancels, the earliest waitlisted person is confirmed automatically.
Every register/cancel/decision locks the event row so capacity can't be oversold. A rejected registration can't re-register. Leader decisions and event cancellations write the audit log.
Registration lists show a phone number only when that user turned on `privacy_show_phone`; the matrix lets leaders see contact details in their scope, but that needs a product decision on what "contact details" covers.

## 012 — QR credential is a stored random token (2026-12-07)
Replaces the earlier plan (architecture doc and data model) of `HMAC(user_id, qr_secret_version)`: an HMAC payload has to carry the user id to be checked, and step 4 requires a payload with no personal data or database id. `User.qr_token` holds a random 192-bit token (unique index), created on first request, replaced on demand. The old `qr_secret_version` field was removed; it was never used.
The token is stored in plain form so the member can fetch their code again on a new phone. A leaked token only lets someone be checked in as that person, and the member can revoke it.
Payload format `mb1.<token>` so the scanner can reject foreign QR codes and the format can be versioned.

## 013 — Check-in rules (2026-12-07)
One `CheckIn` per registration, also stored with event and user for reporting; unique on registration and on (event, user). QR and manual check-in share one function (`events.rules.check_in`) so they can't apply different rules. Window: 2 h before start to 2 h after end. Checked: the event row lock, then the unique constraints with a savepoint fallback. Both paths were tested with 8 concurrent threads on Postgres 16.
Walk-ins can be registered and checked in from the scanner by QR when capacity remains and the event needs neither prior approval nor a pickup selection. Offline scan queue and sync, and per-activity check-in, remain unbuilt.

## 014 — Feeds, review and moderation scope (2026-12-07)
Feed types mirror org scopes (gathering place, ward, stake); group feeds come with step 6. Read/post rules in `community/rules.py`, details in docs/api/feed-and-moderation.md.
"Friends' first posts need approval until they have attended an event" (03-Roles) is applied to all `limited` users, and "attended" means checked in at least once.
Moderation scope reuses `scoped_places`. Stake roles now also cover gathering places that serve the stake (needed so a stake leader can moderate the Christiansborg feed; it also lets them run events there).
Moderation actions are recorded in `AuditLog` only; the separate `ModerationAction` table from the data model was not added because nothing reads it yet.
Not built yet: warn/suspend users from the queue, reporting users and events, telling reporters the outcome (needs notifications), pinned announcements (step 6).

## 015 — Groups and announcements (2026-12-07)
Group admins are `GroupMembership.role = admin`, not a `RoleAssignment`, so one table says who is in a group and who runs it. Group admins can edit the group, manage members and announce/pin in it; hiding content stays with the gathering place's moderators.
Who may announce and pin in a gathering place/ward/stake feed = who may create events for that audience. Pinned posts are returned beside the first page rather than sorted into it, because cursor pagination can't order on a pinned flag.
Private groups require admin approval to join. Requests notify group admins; approval adds the member and notifies them. Group feeds and member lists remain restricted to members and moderators. Announcement notifications are sent by the existing notification outbox. Group discovery is still limited to the member's gathering place.

## 016 — Notifications: database outbox + cron command (2026-12-07)
Notifications are written to the `Notification` table inside the same transaction as the change that caused them, and `manage.py notify_tick` (run every minute) queues due reminders and delivers them. Redis is used for shared request throttling, not the notification outbox.
Web push uses `pywebpush`; real browser delivery still needs an end-to-end pilot check.
SMS fallbacks are sent for reminders and cancellations only when push did not reach the person, the person has opted in under Profile, and mNotify is configured. Event SMS is off by default; login OTP is separate.
Not built: email, "followers notified when an event is published".

## 017 — Reports and CSV export (2026-12-07)
Reports are computed on request from registrations and check-ins (no stored stats); fine at pilot size. Exports go through the event-management scope, hide phones unless the person allowed it, guard against spreadsheet formula injection and are audited because personal data leaves the system.
Platform-wide analytics are available under Leader tools (decision 033); event-level registration and attendance breakdowns are shown in the leader event report.

## 018 — Frontend PWA (2026-12-07)
Next.js 16 App Router, client-rendered behind auth (the signed-in area is a Suspense shell, so nothing private is prerendered). Next rewrites `/api` and `/media` to Django, so the browser talks to one origin and no CORS is needed; the rewrite puts back the trailing slash Django expects.
The short-lived access token is kept in localStorage for offline-friendly startup; the rotating refresh token is in an HttpOnly same-site cookie. The access token remains readable by JavaScript and should be revisited before wider rollout (decision 037).
Hand-written service worker (`public/sw.js`), no Workbox: never caches `/api`, cache-first for static assets and images, network-first for pages with an offline page. The QR payload is cached on the device and drawn locally, so My QR works offline. Push messages are shown by the same worker.
Not built yet: leader screens (approvals, event editor, scanner, registrations, reports, moderation queue, group admin), account deletion and data download.

## 019 — Leader screens (2026-12-07)
Leader tools live in the same app under `/leader`, shown when the user's roles allow (`lib/roles.ts` mirrors the backend role maps; the API still decides). Screens: approvals, events I run (numbers, registrations, approve/decline, CSV), create/edit/cancel event, scanner with manual check-in, moderation queue with warn/suspend.
Scanner: built-in `BarcodeDetector` where the browser has it (Chrome on Android), otherwise `jsqr`, loaded only on those browsers. Check-in stays online-only: the server must decide each scan (duplicates, eligibility), so an offline queue would show false greens at the door. Manual check-in by name covers phones without signal.
Warn/suspend added to the API (03-Roles matrix): warned members become `limited` so their posts need review again. Leaders cannot be warned or suspended through the app; that stays with national admins in Django admin.
Not built yet: offline check-in queue.

## 020 — Pilot hosting: Docker Compose with Caddy (2026-12-07)

One server runs `docker-compose.yml`: Postgres, Redis for shared throttling, API (gunicorn), worker loop for `notify_tick`, Next.js standalone, Caddy and a daily `pg_dump`. Caddy replaces the planned nginx because it obtains and renews HTTPS certificates itself, removing certbot setup. Feedback is stored in `moderation.Feedback` and read in the admin; `GET /api/health/` serves uptime monitors. Runbook: `docs/pilot.md`.

## 021 — Email login codes for the pilot (2026-12-07)

Until an SMS provider is funded, `OTP_CHANNEL=email` sends login codes by email through Django's SMTP backend (Brevo SMTP relay; no new dependency, any SMTP provider works). The phone number stays the account identity so switching back to SMS needs no data migration. To stop account takeover, an existing account only ever receives codes at its own stored email; a new account gives an email once and it is saved on first login; an email already on another account is refused. Trade-off accepted for a closed pilot: phone numbers are not verified, and the request endpoint reveals whether a phone is registered.

## 022 — Self-service account deletion (2026-12-07)

`DELETE /api/me/ {code}` (code from `/api/auth/otp/request/`, as in 04-User-Flows §8). The user row is kept but anonymized at once rather than purged after 30 days, so check-ins and reports stay as anonymous counts and no purge job is needed: names, email, photo, bio, birth date, interests, QR token, roles, group memberships, push subscriptions, notifications and OTP codes are removed; posts and comments become `deleted` with their text and images removed; registrations for events that haven't ended are cancelled (waitlist moves up). The phone is replaced with `deleted-<random>` so the number can sign up again as a new account. Logic in `accounts/deletion.py`; the deletion is audited.
Phone changes: see 024.

## 023 — Download my data (2026-12-07)

`GET /api/me/export/` returns one JSON file (Profile → Download my data): profile, registrations, check-ins, groups, posts with image links, comments, reactions, reports filed and feedback. Left out: the QR token (a credential) and other people's personal data (who handled a report, who approved a registration). Each export is audited. Built in `accounts/export.py`.

## 024 — Changing phone number (2026-12-07)

`POST /api/me/phone/ {phone}` sends a code, `{phone, code}` switches the account to it (Profile → Change phone number). With `OTP_CHANNEL=sms` the code goes to the new number, which proves the user holds it. With `OTP_CHANNEL=email` (pilot) it goes to the account's own email, so the new number is not verified, same trade-off as 021. Numbers already on another account are refused; the change is audited.

## 025 — Offline copies of feed, events and groups (2026-12-07)

MVP 2.8 asks for the last-viewed feed and events offline. The service worker still never caches `/api` (018); instead `useLoad(key, load, true)` keeps the last good answer in localStorage (`mb.cache:<key>`) and shows it with an "offline" notice when the network fails. Used for the home and group feeds (first page), events list and detail, groups list and detail. Sign-out clears every saved copy. Copies are refreshed on every successful load, not on a timer.

## 026 — Learning module (R2) (2026-12-07)

New `learning` app: `Course` (06-Data-Model "Class"; renamed because `class` is a Python keyword), `Lesson`, `ClassSession`, `Enrollment`, `SessionAttendance`, `LessonProgress`, `Quiz`/`Question`/`Attempt`, `Certificate`. API in `learning/views.py`.
Teachers are `Course.teacher`, not a `RoleAssignment`, so the 03-Roles "Teacher (Class scope)" role lives on the class itself (same reasoning as group admins, 015). Classes are managed by the teacher and by event managers of the gathering place; a session's own `teacher` is the rota and may take attendance for that session only.
Lessons show their outline to everyone but their notes only to learners; lesson notes are cached on the device for offline reading. Quiz answers are never sent before submitting; after an attempt the right answers are returned so learners can learn from mistakes. Questions lock once anyone has answered.
Certificates are issued when the teacher marks a learner finished; `/certificates/<code>` is a public, printable verification page.
Class discussion reuses the feed as a `course` feed type (community/rules.py), so posting, reports and moderation work unchanged.
Navigation: bottom tabs are now Home, Events, My QR, Learn, Groups; the profile moved to the top bar on phones.

## 027 — Private messaging (R2) (2026-12-07)

New `messaging` app following 07-Safety §5. People connect first (request → accept); only connected people can message. Friends (`limited`) can send requests only after attending an event but can always accept. Requests can be declined; blocking ends the connection and hides both people from each other everywhere in messaging. At most 20 new requests a day.
One `Conversation` per pair (ordered ids, unique). The chat polls every 15 s only while open and visible (low data); there is no websocket server. A new-message notification is created only if there isn't already an unread one for that chat.
Reporting: only the receiver can report a message. Moderators of the sender's ward or gathering place see just the reported message (never the whole conversation), can remove it, and can warn or suspend the sender. Private messages are not browsable in Django admin.
Account deletion removes connections and blocks and blanks the person's sent messages; data download includes connections and sent messages.

## 028 — Twi and Ga labels (R2) (2026-12-07)

`User.language` (en / tw / gaa), chosen under Profile → Language. `frontend/src/lib/i18n.ts` holds one dictionary per language and `useT()`; any key missing in Twi or Ga falls back to English, so partial translations are safe. Translated so far: main navigation, home greeting and headings, profile actions.
The Twi and Ga strings are drafts written without a native speaker. They must be reviewed by fluent speakers (ideally a YSA in each language) before launch; edit them in `i18n.ts`. No i18n library: a typed dictionary covers labels, and a library (e.g. next-intl) is worth it only if full-text translation is requested.

## 029 — Service projects, temple trips, service hours and the YSA Passport (R3) (2026-12-07)

Service projects, temple trips and devotionals are `Event.kind` values, not new models, so registration, waitlist, QR check-in, reminders and CSV export all work unchanged. Temple trips add `pickup_points` (a list on the event); a registrant picks one, and it shows on the leader's list and the CSV ("transport").
Service hours (`faith.ServiceHours`, 0.5–24 h per entry) are auto-approved when the person was checked in to the linked service project; otherwise a gathering-place event manager approves them under Leader tools → Service hours.
The YSA Passport (`GET /api/passport/`) is computed on read from check-ins (by event kind), completed courses and approved service hours, so it can never drift from the records it summarises.

## 030 — Career hub and mentorship (R3) (2026-12-07)

New `growth` app. **Opportunities** (job, internship, scholarship, training, resource) are posted by event managers for a gathering place they manage and shown to every member until `closes_on`. The **member business directory** and **mentor profiles** are member-created but listed only after a leader of the owner's home gathering place approves them (Leader tools → Businesses and mentors); editing a listing's text sends it back for review. Members may list up to 3 businesses.
**Mentorship:** a member asks an approved, available mentor (max 3 open requests). Accepting creates an accepted messaging `Connection`, so mentoring conversations use the existing messaging, blocking and reporting rules (decision 027) rather than a separate channel. Either side can end it. All of it is included in data export and removed on account deletion.

## 031 — Come Follow Me, devotionals, spotlights, newcomer buddies and the welcome path (R3) (2026-12-07)

**Study threads, devotional thoughts and member spotlights** are ordinary feed posts with a `topic` and `title` (`community.Post`), so reactions, comments, reporting and moderation all apply. Only people who can announce in a feed may post a topic; topic posts are visible at once. `GET /api/posts/topic/?topic=` lists them across every feed the reader can see; the Study page (linked from Learn) shows them, with upcoming devotional events.
**Newcomer buddy:** approved members opt in on Profile (`growth.BuddyVolunteer`). Event managers see people who joined in the last 90 days in their places (Leader tools → Newcomers) and pair each with a volunteer (`growth.Buddy`, one per newcomer). Pairing creates an accepted messaging connection and notifies both.
**Welcome path (friends pathway):** a checklist on Home computed from real activity (profile, buddy, first activity, group, devotional, class; for friends also "would like to learn more"). Nothing is stored, and leaders see each newcomer's progress and the "wants to learn more" flag so they can follow up in person.

## 032 — Paid events with Mobile Money (R3) (2026-12-07)

Events can set a `price` (GH₵) plus the MoMo number and registered name to pay to. A registered member sends Mobile Money and submits the transaction ID (`POST /api/events/<id>/pay/`); a leader checks it against their MoMo statement and confirms or rejects it (`POST .../registrations/<reg_id>/payment/ {action: confirm|reject|cash}`), or records cash. One `events.Payment` per registration; a transaction ID can't be reused within an event; every leader decision is audited; payment status is in the registrations list, the CSV export and the member's data export. Registration and check-in do not depend on payment, so leaders decide at the door.
**No payment gateway is integrated yet.** Automated collection (e.g. Hubtel, Paystack or MTN MoMo API, with callbacks that set `Payment.status`) needs a merchant account and keys, and must be built and tested against the provider's sandbox before use. The manual flow above works without any provider and stays as the fallback.

## 033 — Regions, multi-stake conferences and leader analytics (R4) (2026-12-07)

**Regions:** new role `regional_leader` scoped to a `Region`. It has the same powers as a stake leader across every stake in the region (approve, moderate, suspend, run events); `scoped_places` now also returns `"region"`. Events can target `audience_scope="region"`, seen by approved members whose ward's stake is in that region (friends see public audiences only, as before).
**Conferences:** `Event.kind = "conference"` plus a programme (`events.AgendaItem`: time, title, speaker, room). Leaders replace the whole programme at once (`PUT /api/events/<id>/agenda/`), and items must fall within a day of the event's dates. The event page shows it grouped by day. Conferences reuse registration, waitlist, payments and QR check-in.
**Analytics** (`GET /api/analytics/`, Leader tools → Analytics): aggregate counts over the places the caller's role covers (gathering place, stake, region or country): members, friends, pending, % active (checked in within 90 days), events held, service hours, classes completed, 12-month sign-ups and check-ins, and a per-stake (or per-region for national) table. It returns counts only, never names. It's computed on request; if it gets slow at national scale, cache it or snapshot it nightly.

## 034 — Shared USSD event browsing and registration

The first USSD slice uses mNotify's shared USSD callback. Callers can browse published, free gathering-place and national events marked `friends_welcome`, then register when the caller's MSISDN matches an onboarded account. Registration goes through `events.rules.register`, preserving approval, capacity and waitlist behavior. Paid events and ward/stake events are omitted. The callback is disabled unless `USSD_CALLBACK_TOKEN` is configured; mNotify's published callback schema does not document request signing, so the endpoint uses a high-entropy secret URL and HTTPS. The session input must contain the accumulated menu path. No sandbox is available; configure and test on an assigned shared code before pilot use. This initial slice does not cover account creation, payments, or other app features.

## 035 — Outgoing SMS through mNotify

`common.sms.send_sms` uses mNotify BMS Quick SMS when `MNOTIFY_API_KEY` and an approved `MNOTIFY_SMS_SENDER` are configured. OTPs are flagged as OTP campaigns and require an OTP-approved sender ID with its OTP URL configured at mNotify; notification fallbacks use ordinary SMS. `OTP_CHANNEL=email` remains the pilot default until credentials, sender approval and a real delivery have been confirmed. The provider key is passed in the query string as required by the documented API, so outbound HTTP query logging must stay disabled. mNotify's published API does not describe inbound SMS commands; see decision 036 for the separate two-way SMS provider.

## 036 — Two-way SMS access via eSMS Africa

Because mNotify's documented SMS API does not provide inbound SMS callbacks, a separate eSMS Africa two-way keyword handles inbound `EVENTS`, `JOIN <code>`, `MY EVENTS`, `CANCEL <code>`, and `STATUS` commands. The signed HMAC webhook is restricted to the configured service ID; reply receipts deduplicate provider retries without persisting phone numbers or message bodies. Registration uses the existing public-event visibility, registration, and cancellation rules. Status replies omit leader notes and profile details. mNotify remains the outbound OTP/notification provider. eSMS's published Ghana pricing includes a USD 100 setup fee and USD 50 monthly keyword fee, plus inbound and outbound message charges; no keyword is requested or charges incurred by the code change.

## 037 — Keep refresh tokens in an HttpOnly cookie

OTP sign-in and token refresh set the rotating refresh token in an HttpOnly, same-site cookie scoped to `/api/auth/`. The frontend keeps only the short-lived access token in localStorage so the app shell and personal QR can still render offline. The refresh endpoint accepts an old body token once and migrates it into the cookie. This reduces long-lived credential exposure to injected scripts; the access token remains readable by JavaScript and should be revisited before wider rollout.

## 038 — Dark-first visual theme (2026-12-07)

The app is dark-first: deep navy-charcoal canvas (`#0C1322`), surfaces `#141E33`, raised fills `#1C2844`, ink `#F1F4FA`, secondary text `#B4BED4` (about 8.7:1 on surfaces, chosen for outdoor readability), brand navy `#203D8C` for filled marks, and orange `#FF7A1A` for primary actions with dark text on it (`on-accent`). Small orange text uses `#FFA45E`. Tokens live in `frontend/src/app/globals.css`; components use semantic classes (`bg-surface`, `text-ink`, `bg-mist`, `text-slate`), so a future light theme is a token swap. `.theme-light` restores the light palette for printable certificates.
The one glossy signature is `gloss-accent` on primary actions (top highlight plus an ember underglow), with `gloss-navy` for navy marks such as the event date badge. Sticky bars use a mostly opaque `bar-glass` with light blur. There are no glass content panels. Page loads show skeleton rows; offline errors say so with their own icon; all motion is behind `motion-safe` or the reduced-motion rule. Fonts are unchanged (Montserrat display, Inter body) and the white logo is used throughout.

**Light mode** (added the same day): Profile → Appearance offers Dark (default), Light, or Match my phone, saved per device in `localStorage` (`mb.theme`). An inline script in `<head>` sets `data-theme` before first paint, so there's no flash; the light palette is the `.theme-light` token set. The logo switches between the white and navy files with CSS.

## 039 — Social-network conveniences and a working leader dashboard

Borrowed patterns members already know from Facebook, built on our own data rules:
- **Search** (`GET /api/search/?q=`, at least 2 characters): up to 5 each of people, events, groups, classes and posts. It reuses the existing visibility rules, so it never shows anything the person couldn't open directly. The sidebar search box and the mobile search icon both lead to `/search`.
- **Unread badges** (`GET /api/badges/`): notification, message and connection-request counts on the bell and chat icons. Polled every 60 seconds only while the tab is visible, and on navigation, which is cheap on mobile data.
- **Feed**: a "What's on your mind?" composer that expands on focus, a reaction summary, an action row (react, comment, share via the phone's share sheet or copy link), the latest two comments inline (prefetched, so there's no N+1), and an inline reply box.

**Leader dashboard** (`GET /api/leader/dashboard/`, event managers only): cards for items needing action (only non-zero ones; the rest collapse into a single "nothing waiting" line to keep mobile uncluttered), week-over-week trends for registrations, check-ins and sign-ups, upcoming events with fill bars and quick edits (change capacity, publish a draft, cancel; all through the existing event endpoints and their permission checks), a recent-activity feed, a tools grid, and a turnout table for recent events. Moderator-only leaders see just the tools.

## 040 — AI study helper (Claude)

A "Study helper" panel on the Come Follow Me tab and on every lesson page. A member picks Explain it, Discussion questions, Quiz me or Ask a question, and types a verse, topic or question. On a lesson page the lesson's title, scriptures and notes are the context, so typing is optional.

- **Backend:** new `assist` app; `GET/POST /api/study-helper/`. All SDK use is in `assist/ai.py` (Anthropic Python SDK, `claude-opus-5-5` by default via `AI_MODEL`). Requests stream server-side to avoid HTTP timeouts and use low effort for short answers. A frozen system prompt keeps the prompt cache stable. Server-side refusal fallbacks are on (`fallbacks: "default"`); a final refusal becomes a friendly message. Lesson context is only taken from courses the member can see.
- **Guardrails:** the system prompt keeps answers short and scripture-based, forbids invented quotes and references, says it is not an authority on doctrine (pointing to leaders), and gives crisis guidance (112). Each answer shows "AI answers can be wrong".
- **Cost control:** `AI_DAILY_LIMIT` answers per member per rolling 24 hours (default 10). Failed calls don't count. Each answer is logged as `AssistUse` (mode and token counts only; the question and answer text are **not** stored).
- **Off by default:** with no `ANTHROPIC_API_KEY`, `GET` reports `enabled: false` and the panel is hidden. Tested with a mocked SDK and with a dummy key (it returns the friendly "not available" message). **Not yet tested against the live API.**

## 041 — Shrink photos on the phone before upload

Every photo upload (post photos, profile photo, group cover, event cover) now goes through `lib/shrinkImage.ts` first. It downscales on the device to the size the server keeps anyway (1280 px for posts, 512 for profiles, 1200 for covers), respecting EXIF orientation, and encodes as JPEG at 0.85 because Safari can't encode WebP. A typical 4–8 MB camera photo becomes a few hundred KB of mobile data, and photos no longer hit the server's 5 MB rejection. The server still validates, strips EXIF and re-encodes to WebP. If the browser can't decode a file, or shrinking wouldn't save anything, the original is sent unchanged.

The polish review found that event reminders (24 h and 2 h, with SMS for members who opted in), mark-all-read, inbox previews with unread counts, and photo posts were already built, so this was the only gap.

## 042 — Facebook-style chat pop-ups on desktop

On screens 768 px and wider (where the sidebar appears), chat works like Facebook's:
- The top-bar Messages button opens a **Chats dropdown** (recent conversations, unread dot, last line) instead of leaving the page. "See all in Messages" still goes to the full inbox.
- Picking a chat opens a **docked window** bottom-right (`ChatDock`). Up to 3 stay open; the oldest closes when a fourth opens. Each window can be minimised to a name bar, expanded to the full chat page, or closed. Enter sends; Shift+Enter adds a new line.
- Windows live in the app shell, so they **stay open while you move between pages**.
- When the unread count rises (checked every 60 s, on navigation and when the tab regains focus), the newest unread chat **pops open by itself**. It doesn't pop on first load, or while you're already on Messages.
- Opening a chat marks it read on the server and refreshes the badge straight away (a `mb:badges` window event).

Phones keep full-screen chats, like Facebook's mobile app. The full page and the docked window share one `ChatThread` component, with the same polling, reporting and blocked or not-connected handling. Blocking stays on the full page.

## 043 — Brand palette with Facebook-style structure

The palette comes from the owner's reference (burnt orange #CC5500, royal blue #0047AB, deep navies #030F28 / #001432, black), arranged the way Facebook arranges its own:
- **Three navy surface steps** take the place of Facebook's three greys: canvas `#030F28`, cards `#0A1A3C`, raised fills `#14284F`, lines `#223A66`. Ink `#EAF0FA` (15:1 on cards) and secondary text `#A8B6D0` (8.4:1).
- **Blue does:** primary buttons are royal blue with white text (8.4:1), like Facebook's blue actions. The `navy` button variant is now the blue-tinted secondary action, my own chat bubbles are blue, and links and secondary text use `link` (`#66A5FF` dark / `#0047AB` light).
- **Orange marks:** selected chips and tabs, the active-nav bar, the QR button, the progress bar, the focus ring and small highlight text (`#FF9042` dark / `#A34400` light). Orange fills carry dark navy text (6.4:1); white on orange fails contrast.
- **Light mode** follows Facebook's light layout: a cool canvas `#EEF1F7`, white cards and navy ink.
- Every text/background pair was checked against WCAG AA. The `theme-color`, manifest and offline page match. The light-mode login footer was hard-coded white (invisible) and now uses the secondary text token.

## 044 — All-blue accents

At the owner's request the orange highlights became blue, so the app is navy and blue, and only the logo stays orange. Primary buttons stay deep royal blue (`#0047AB`, white text). Highlights (selected chips and tabs, the active-nav bar, the QR button, progress bars, the focus ring) use sky blue `#4290FF` with navy text (6.0:1) in dark mode, and `#1157E8` with white text (5.9:1) in light mode. Small highlight text is `#89B8FF` dark (8.5:1) and `#0047AB` light (6.9:1). The two shades of blue are far enough apart that a selected chip never looks like a button. The token names `orange*` were kept to avoid touching 100+ class names; `globals.css` notes that they now hold blues.

## 045 — Mix in the logo blue; quieter sidebar highlight

The logo's navy is `#092363`. In dark mode, cards (`#0B1F52`) and raised fills (`#143070`) now lean toward that indigo instead of a neutral navy, with lines `#24448A`. The page stays deep navy `#030F28` and primary buttons stay royal blue `#0047AB`, so the three blues sit side by side: logo indigo for surfaces, royal for actions, sky for highlights. In light mode, primary buttons and my chat bubbles use the logo blue itself (white text, about 15:1), and links stay royal blue. Text contrast on the new surfaces is at least 6.1:1.

The sidebar's selected item lost its blue left bar. It is now a lighter fill (`mist`) behind ink text, with hover staying on `surface`.

## 046 — Logo blue only, original greys back

This replaces the colours in 043–045, at the owner's request: no Facebook-style royal or sky blue. The surfaces go back to the neutral greys from 038 (dark: canvas `#111315`, cards `#191C1F`, fills `#24282C`, lines `#343A40`; light: `#F2F3F4` / white / `#E7E9EB`). The only brand colour is the logo blue `#092363`:
- **Light mode:** logo blue for primary buttons, selected chips, the QR button, progress, links and small highlight text (13:1 on the canvas, white text on it 14.7:1).
- **Dark mode:** primary buttons and my chat bubbles are logo blue with white text, plus a faint ring in a tint of the logo hue, because the logo blue alone is only 1.2:1 against dark grey. Highlights (selected chips, QR button, progress, focus ring, links, small labels) use tints of the same hue, `#86A2EA` (6.8:1) and `#A0B6EE` (8.5:1), with dark text on tinted fills (7.4:1).
- The secondary (`navy`) button is a quiet tint-outlined button. The QR button is flat, without the gradient. `theme-color`, the manifest and the offline page use the grey and the logo blue.

The sidebar highlight from 045 stays: a lighter fill with no bar.

## 047 — Facebook blue as a small accent

Logo blue (`#092363`) stays the main colour for everything at rest: buttons, selected chips, the QR button, progress and chat bubbles. Facebook's blue is used only in two places:
- **Small highlight text** (`orange-deep`: "See all", event-type labels and similar): `#4599FF` in dark mode (Facebook's dark-mode link colour, 5.9:1 on cards) and `#0064D1` in light mode (5.1:1 on the canvas; `#0866FF` is only 4.3:1 on grey at small sizes).
- **Hover:** primary buttons fill with `#0866FF` (white text 4.8:1), and sidebar items turn their text Facebook blue (`fb`) on hover.

New tokens: `fb` (text) and `fb-fill` (hover fill).

## 048 — The logo orange as a "now / celebrate" spark

The logo orange (`#F86800`, token `spark`) is back with one meaning: **now** or **celebrate**, at most one or two per screen. Orange fills always carry dark text (`on-spark`, 6.2:1); small orange text uses `spark-text` (`#FF9042` dark, 7.6:1; `#A34400` light, 5.1:1).
- **My QR button** in the phone tab bar. Check-in is the app's signature action, and this gives the logo's orange a home on every screen.
- **Event cards:** an orange "Happening now" (between start and end), "Starting soon" (within 2 hours) or "Today" pill on published events. Events without an end time count as two hours. `liveLabel()` in `EventCard.tsx`; checked with six fixed-time cases.
- **Celebrations:** finishing the welcome path now shows a "Welcome path complete" card (it used to just disappear), dismissible like before. Class progress bars turn orange at 100%. Finishing a class shows an orange "You finished this class. Well done!" note above the certificate button.

The leader's check-in scanner keeps green for "Checked in". Success at the door has to stay unmistakable, so orange isn't used there.

## 049 — Facebook-style reactions

The four reaction buttons became one Facebook-style **Like** button with a reaction tray.
- **Set:** 👍 Like, ❤️ Love, 🥰 Care, 😆 Haha, 😮 Wow, 😢 Sad, and our own 🙏 Pray and 🎉 Celebrate. Facebook's 😡 Angry is deliberately left out, because it doesn't suit a faith community, and the API rejects it. These are standard Unicode emoji, not Facebook's artwork. Backend: four new `Reaction.Type` choices (migration `community 0006`, choices only). The test covers every new type and the rejected "angry".
- **Interaction:** a tap likes the post, or removes your current reaction. The tray opens on mouse hover (450 ms), press-and-hold on touch (450 ms, and the hold doesn't also like the post), or Arrow Up on the keyboard. Arrow keys move through the tray and Escape closes it. Each emoji enlarges on hover with a label. The tray rises in with a short animation that respects reduced motion. On phones all 8 fit at 36 px.
- **Button state:** shows your reaction's emoji and name in Facebook's colours (Like `fb` blue, Love red, Care/Haha/Wow/Sad yellow, Pray/Celebrate orange). Every colour passes AA in both themes.
- **Summary:** the top three reactions as overlapping emoji, then "You and N others" or the total, with a screen-reader breakdown.
- The action row is Facebook's Like / Comment / Share, each taking an equal share of the width.
- The composer prompt now uses only the first word of the first name.

Verified in headless Chrome: desktop hover opens the tray, picking Love sets it, and tapping the main button removes it. A phone press-and-hold opens the tray without liking, and the tray stays open after release.

## 050 — Reaction tray art: Like and Love as colour badges (2026-12-07)

Like and Love render as filled badges (white thumb on blue, white heart on red, light top-to-bottom gradient), matching the Facebook tray the owner shared; the faces stay system emoji. The tray is packed tight with no gaps between emoji. The same art is used in the tray, on the reacted button (a filled thumb in fb blue for Like) and in the overlapping summary. We draw the two badges ourselves with lucide icons, with no copied Facebook artwork.

## 051 — Family history (2026-12-07)

PRD D lists family history activities. This builds two parts.
- **Fan chart.** A private 5-generation tree (`faith.Ancestor`) stores each person by Ahnentafel number, from 2 (father) to 31. One row per spot is unique per user, and `PUT /api/family/ancestors/<n>/` adds or changes the person at that spot. The chart is a hand-drawn SVG half-fan with the father's side on the left. The two inner rings are labelled along the arc and the two outer rings outwards from the centre. Wedges holding someone whose temple work is done are tinted spark orange. Each wedge is a focusable button whose label names the relationship ("Father's mother's father"). It opens a native `<dialog>` editor, and the fan opens out once on load (respecting reduced motion).
- **Work log.** `faith.FamilyHistoryLog` records indexed records, ancestors found, names taken to the temple and stories saved. Entries are self-reported and not reviewed, because they only feed the member's own totals and an anonymous "this month at your gathering place" card (totals and a member count, never names or notes).

Privacy:
- Trees are visible only to their owner and are left out of the Django admin.
- Both models are included in "Download my data" and are deleted with the account (cascade).
- We link out to FamilySearch for the actual research. There is no FamilySearch integration.

## 052 — Birthday shout-outs (2026-12-07)

Birthdays are **opt-in**. Until now `date_of_birth` was used only to confirm 18+, so it is shared only if the member ticks "Celebrate my birthday with my gathering place" (`User.celebrate_birthday`, default off). Even then only the day is shown, never the year or age.
- `GET /api/birthdays/` lists people at the viewer's home gathering place whose birthday is today and who opted in. Blocked people are excluded both ways. Leap-day birthdays are celebrated on 28 Feb in other years.
- `POST /api/birthdays/<id>/wish/` sends one "happy birthday" per person per year (`community.BirthdayWish`, unique per sender, recipient and year). It notifies the recipient, and repeat taps change nothing.
- On your own birthday the home page shows a navy card with a one-time confetti fall (hidden under reduced motion) and who has wished you.
- The flag is in "Download my data" and is cleared when the account is deleted.

The privacy note in `07-Safety-Privacy-Moderation.md` should mention this optional use of the date of birth.

## 053 — Event photo albums (2026-12-07)

Every event has a shared album, `events.EventPhoto`:
- **Who sees it.** Anyone who can see the event.
- **Who adds photos.** People checked in to the event and its organisers, only once the event has started. Draft or cancelled events take no photos.
- **Limits.** Up to 20 photos per person per event. Phones shrink photos before upload, and the server re-encodes them to WebP at 1600 px or less and strips EXIF/GPS (the same `ImageUploadField` as posts).
- **Removing.** The uploader or an organiser can delete a photo for good.

A photo has a post's shape (`author`, `text`, `status`), so it uses the existing report and moderation pipeline: `Report.Target.PHOTO`.
- Moderators of the event's gathering place, and its organisers, see reported photos in the moderation queue with the image shown, and can hide or restore them as usual.
- The author is told "Your photo was hidden", and reporters get a link back to the event.

On the event page the album is a mosaic: one large tile and five small, with "+N" on the last when there are more. Tapping opens a full-screen viewer with swipe, arrow keys and Esc. It opens with focus on Close, so Enter never deletes by accident.

**Account deletion (correction to 051).** Deleting an account anonymises the user row rather than deleting it, so nothing cascades. `delete_account` now explicitly removes the member's family tree, family history log, birthday wishes (sent and received) and event photos (including the files). A test covers this. Event photos are also included in "Download my data".

## 054 — Launch-readiness pass (2026-12-07)

- `deploy/Caddyfile` now sends hardening headers on every response: HSTS, nosniff, `X-Frame-Options: DENY`, a strict referrer policy, and a Permissions-Policy that allows the camera for this site only, for QR scanning. `/media/*` gets a sandboxing CSP so an upload can never run as a page.
- Event photo uploads are throttled per IP (`upload`: 120/hour).
- `docs/launch.md` lists what's ready and what the owner must do before public launch: Data Protection Commission registration, legal review, off-site backups with a tested restore, real organisation data, push and login providers, the HSTS-subdomain decision, and a slow-3G check.

## 055 — Real Ghana stakes and districts (2026-12-07)

`manage.py load_ghana_units` loads the Church's 32 stakes and 14 districts in Ghana from `org/data/ghana_units.py`.
- **Source.** Wikipedia's unit table, "as of July 2026". Sources disagreed on the totals: the infobox says 31 stakes and 13 districts. I used the dated table, which includes the Kpong Stake (Jul 2026) and the Effiduasi and Mampong Districts (Nov 2026). A leader should confirm the list against the Church's directory.
- **Regions.** Units are grouped under Ghana's administrative regions (10 used), worked out from each unit's town. The Accra Kasoa Stake goes under Central, because Kasoa is in the Central Region.
- **Safe to re-run.** The command adds missing units and fixes names, types and regions, but never deletes anything. It renames the demo "Christiansborg" stake in place, so existing members and events stay linked.

Ward and branch names aren't published anywhere reliable, so none were invented. Stake leaders or staff type them on the stake's admin page (a new wards inline, with a ward count in the list). Gathering places are also entered by hand.

The region, stake and ward pickers (sign-up, ward change, friend-to-member) now offer only stakes that are **ready**: at least one active ward and an active gathering place serving them. That way nobody can pick a stake and get stuck. The admin shows all units.

## 056 — Photo collages and "People you may know" (2026-12-07)

**Photo collage.** Post photos now use Facebook's layouts:
- 1 photo keeps its own shape, between 4:5 and 1.91:1.
- 2 photos sit side by side.
- 3 or 4 photos put the first one large on the left, with the rest stacked on the right.

Tapping a photo opens a full-screen viewer. The viewer is now a shared `Lightbox` component, which the event albums use too.

**People you may know.** `GET /api/people/suggestions/` returns up to 15 people.
- **Who appears.** People at your gathering place, in your ward or in your groups who are active, have finished signing up and have a name.
- **Who is excluded.** Anyone you already have a connection or request with (in either direction, including declined), anyone blocked either way, and anyone you dismissed (`messaging.SuggestionDismissal`, cleared when either account is deleted).
- **Ranking.** Mutual connections count most, then same ward, then shared groups, then having a photo.
- **Who sees it.** The list is empty for anyone who can't send connection requests yet, so the carousel never offers a button that would fail.

The home feed shows it after the second post as a horizontal carousel. Each card has a photo, or initials on navy, plus an ✕ to dismiss, the name, the mutual count with tiny faces, and a Connect button. "See all" goes to Messages → Find people. Connecting uses the existing request rules: a daily limit and notifications.

## 057 — Gathering-place layout patterns (home and class page)

Borrowed layout patterns, not looks, from a YSA gathering-place app screenshot. Everything uses our own navy, spark and theme tokens.
- Home: a swipeable strip of up to 6 published upcoming events (`FeaturedEvents`: cover or navy gradient, white date badge, place and title), a navy "Quick check-in" card linking to `/qr` for members who aren't pending, and compact `EventRow` cards (time chip, title, place, number going, chevron) in the upcoming list. The strip uses `contain: inline-size` so its scroll content can't widen the page on desktop.
- Class page: a gradient hero with an overlapping info card (dates, schedule, Share via the Web Share API or a copied link), icon rows for teacher, place and classmates/spots left, a "Your class" block (next class and attendance %) for enrolled members, then "About this class".
No API changes.

## 058 — QR code moves out of the bottom bar

The raised orange QR button left the mobile bottom bar, which is now four tabs (Home, Events, Learn, Groups). On phones the QR code opens from a QR icon in the top bar and from the home "Quick check-in" card. The desktop sidebar keeps "My QR". Leaders still scan from each event's scan page.

## 059 — Colourful sidebar icons

The desktop sidebar now uses bright duotone icons in the spirit of Facebook's colourful left menu, with our own lucide glyphs rather than its artwork. Each destination keeps one colour (Home blue, Events red, My QR orange, Learn green, Groups sky, Messages violet, Notifications amber, Me teal, Leader tools indigo). Each icon has a 28% fill under a full stroke, with mid-tone colours chosen to read on both the dark and light canvas. The text labels stay ink and slate, so colour never carries meaning on its own.

## 060 — Sidebar icons become solid gradient badges

This replaces the duotone outlines from decision 059, which didn't read like Facebook's menu. Each sidebar item now has a 36px gradient badge (a circle or a squircle) holding a white lucide glyph. The colours are the same as in 059, and the labels are full ink colour, like Facebook's. The glyphs are our own, not Facebook's artwork.

## 062 — "Gathering Pass": brand palette, light by default, events as passes (2026-12-08)

This replaces the colours in decisions 043–048 and the sidebar icons in 059–060. The owner confirmed that the brand guidelines are binding (navy `#0A2463`, orange `#FF6A00`, deep orange `#B04A00`, mist `#F6F7FB`, slate `#3B4A6B`, Montserrat and Inter). Design direction "Gathering Pass": every event you join is a pass you carry.

- **Light is the default theme.** Members read their phones outdoors in daylight. Dark stays available under Profile → Appearance (Light / Dark / Auto) as a navy-charcoal night palette. Devices that already saved "dark" keep it.
- **Shell.**
  - A navy app bar with the white logo, search, and QR, messages, notifications and profile icons.
  - A light desktop sidebar with plain outline icons. The active item is a white card with an orange icon.
  - A solid white bottom tab bar on phones, replacing the floating glass dock. The active tab is orange.
  - Unread counts are orange with navy figures.
- **Colour jobs.**
  - Navy for ordinary buttons and selected chips and tabs.
  - Orange (`accent` button) for the one key action on a screen: Check in, Register, Show my QR, Send code, Finish.
  - Deep orange for small orange text.
  - Event-type "wristband" colours (`band-*`): activity and conference orange, devotional navy, service green, temple trip plum.
- **Signature.**
  - Event cards are passes: a navy date stub, a dashed tear line with punched notches (`tear` utility), then the details.
  - Home leads with "Your next pass" and a one-tap Check in.
  - The QR page is a lanyard badge.
  - The event page is a pass hero with a single "Your place" action card. Cancelling a registration sits apart, as a danger button.
- **Kit (`components/ui.tsx`).** New `accent` button. `secondary` and `ghost` buttons are white with a hairline ring. `danger` is outlined. Inputs are white with an orange focus ring. Chips and segmented tabs share one look. `surface-gloss` was renamed `surface-card` (white, hairline border, soft navy-tinted shadow). The gloss and glass utilities and decorative gradients are gone.
- **Progress.** In the welcome path and onboarding, done steps are navy, the current step is orange (with a "Next" tag), and later steps are outlined.
- **Login.** A navy panel with a big "Connect. Grow. Belong." headline and an orange bloom shape. The form sits directly on the page.
- **Fixes found during the redesign:**
  - The home "Explore events" button was white text on white.
  - The leader dashboard overflowed sideways on phones.
  - The chat composer sat under the bottom tabs.
  - The served logo WebPs had faint semi-transparent white pixels that showed a box on navy.
  - The placeholder "Mingle Bible community" card on home was removed.

## 063 — Hard-to-change profile details (2026-12-08)

- **Email** is the login key (codes go there on the email channel), so `PATCH /api/me/` no longer changes it. `POST /api/me/email/` sends one code to the new address (it works) and one to the current address (the owner agrees); both must match, and each code is bound to the address it went to. Adding a first email needs only the new-address code. The codes use their own OTP keys (`n`/`o` + phone digits), so they never collide with login codes. A member who lost the old inbox asks a leader/admin.
- **Real name** (first/last) is free to edit while the account is pending; once approved it changes only through `POST /api/me/name-change/`, which a leader approves in `/leader/approvals` (`/api/name-changes/`). Scope: leaders whose roles cover the person's ward or home gathering place — leaders included, never their own request. At most one *approved* change per 60 days; rejections don't count. Display name stays free.
- **Date of birth** is set once at onboarding and is not on the profile API; only staff can correct it in Django admin.
- Everything is audited (`email_changed`, `name_change_*`).

## 064 — On-screen login codes for pilot testing (2026-12-11)

`OTP_SHOW_CODE=1` returns the login code in the request response (the login page already fills in `debug_code`) and sends nothing. It exists so testers can sign up while email delivery from the pilot server is blocked by Brevo's IP allow-list. Staff accounts never get an on-screen code; theirs is still emailed. Trade-off accepted for a closed test only: anyone who knows a member's phone number can sign in as them. Off by default; turn it off before inviting anyone beyond the test group.

## 065 — Admin restyled with django-unfold (2026-12-15)

The Django admin now uses the `django-unfold` theme (MIT, depends only on Django, no build step; fonts and charts are bundled, so the admin no longer loads Google Fonts). Chosen over hand-overriding Django's ~20 admin templates, which would have to be re-checked on every Django upgrade. Models, permissions and business logic are unchanged: admin classes now inherit `common.admin_base.ModelAdmin` (Unfold's, plus a coloured badge for every `status` column) and Unfold's inlines.

- Sidebar sections, icons and the orange "waiting" counts are defined in `config/admin_ui.py` (`SECTIONS`, `QUEUES`); an entry only shows if the person may view that model.
- The dashboard (`templates/admin/index.html`) shows only real data: review queues, member/event/post/feedback totals, weekly sign-ups (12 weeks), upcoming events, newest members and the audit log, each behind its view permission.
- `LOGIN_REDIRECT_URL = "/admin/"` because Unfold's login form has no hidden `next` field.
- Six models got proper plural names (service hours, buddies, businesses, opportunities, quizzes, feedback); the migrations change metadata only.
- Test: `accounts/tests_admin_ui.py` opens every registered model's list, search, add and change pages.

## 066 — Wards come from clerks' spreadsheets, not the Church website (2026-12-15)

The Church's meetinghouse locator is the only complete list of Ghana's wards, branches and meetinghouses, but the churchofjesuschrist.org Terms of Use ("Code of Conduct") forbid robots or other automatic means to access or copy the site, and posting its material elsewhere without written permission. So the list is not scraped, with or without a member's login. Instead stake clerks (who can export their units from Leader and Clerk Resources) fill in a spreadsheet:

- `manage.py load_wards --template wards.xlsx` writes the sheet with every active stake already listed, a stake drop-down and a ward/branch drop-down.
- `manage.py load_wards wards.xlsx --dry-run` reports what would be added and which rows need fixing; without `--dry-run` it saves.
- Matching on the stake name ignores case and spaces. A ward that already exists under its stake is skipped; nothing is deleted. Test: `org/tests_wards_import.py`.

OpenStreetMap (ODbL, reusable with credit) may hold some meetinghouse locations, but not which wards meet there; it was not used.

## 067 — Members can add a missing ward or branch at sign-up

Most stakes have only a few wards loaded. At sign-up a member who can't find theirs picks "My ward or branch isn't listed" and types its name. The ward is created under the chosen stake (or an existing one with the same name is reused), the action is audit-logged, and a leader checks it when approving the member. Leaders fix or merge wrong names in Admin.

## 068 — Members choose their Church calling

Members pick a calling at sign-up (required; "No calling right now" is the first choice) and can change it on their profile. The list lives in `backend/accounts/callings.py`, grouped for the picker and served at `/api/callings/`; it is our own list of common callings, not copied from Church sites. Friends of the Church have no calling. It is shown only to the member and to admins (Admin → Users can filter by calling).

## 069 — The community guidelines are an agreement at sign-up

The first sign-up screen shows the guidelines in full as "Our community agreement", with its own "I agree" box, separate from the terms and privacy box. The server refuses sign-up without it and records `guidelines_accepted_at`. The list lives in `frontend/src/lib/guidelines.ts` and is also what /guidelines shows, so the two never drift apart.

## 070 — Scriptures in the app

A Scriptures section (Learn → Scriptures, `/scriptures`) holds the standard works: the Bible (KJV), Book of Mormon, Doctrine and Covenants and Pearl of Great Price, 87 books and 41,995 verses. The verse text comes from the open bcbooks/scriptures-json data set, which leaves out footnotes, chapter summaries and introductions. It is packed in `backend/scriptures/data/standard_works.json.gz` and loaded with `manage.py load_scriptures` (safe to run again). Readers load one chapter at a time to keep data use low. Search takes a reference ("Alma 32:21", "D&C 4") or words, matching verses that contain all of them. The owner will seek the Church's approval for the text before public launch.

## 071 — Scriptures can be downloaded for offline use

"Download for offline" on the Scriptures page fetches every verse once from `/api/scriptures/download/` (about 2 MB, gzipped, built once per server process) and keeps it in the browser's Cache Storage under `mb-scriptures`. From then on the page reads and searches that copy, so it uses no data and works without a connection; "Remove from this phone" deletes it. The library and reader are one page (`/scriptures?book=&chapter=`) that moves between chapters with `history.pushState`, so no server round trip is needed. The service worker precaches `/scriptures`, serves any saved copy of it offline, and never deletes `mb-scriptures` when it updates. The text is not personal, so it is kept after sign-out.

## 072 — "Install the app" card

The app was already installable (manifest + service worker) but only from the browser menu. A "Get the Mingle Bible app" card now shows on Home (people can hide it) and always on Profile. On Android Chrome, Edge and Samsung Internet the button opens the browser's own install prompt (`beforeinstallprompt`, caught as soon as the app loads). On iPhone and iPad, which have no prompt, it shows the three Safari "Add to Home Screen" steps. The card never shows once the app is installed or on browsers that can't install it. A Play Store listing would be a separate project.

## 073 — Sign in with Google (2026-12-16)
**Decision:** Add "Continue with Google" on the sign-in page for existing accounts whose saved email matches the Google email. New people still sign up with their phone, because the phone is the account key. The Google ID token is checked through Google's tokeninfo endpoint (no new library), and its `aud` must match `GOOGLE_CLIENT_ID`. Saved emails are proven by a code at sign-up and on change, so matching on them is safe.
**Switch:** the button only shows when `GOOGLE_CLIENT_ID` is set on the server (`/api/auth/providers/`). Facebook and other providers are not built yet.

## 074 — Church news from the official Newsroom feeds (2026-12-16)
**Decision:** `/api/church-news/` reads the Church's public RSS feeds (Africa: news-gh.churchofjesuschrist.org/rss, worldwide: newsroom.churchofjesuschrist.org/rss), merges them newest first, and caches the result for 30 minutes for everyone. Only the headline, date, a short plain-text summary and a link back are shown; the full article opens on the Church's site. Links must be on churchofjesuschrist.org, and no feed HTML is ever rendered. Shown as "Church news" on Home (latest 3) and at `/news`, and saved on the phone for offline viewing.

## 075 — Status updates (24-hour photo or text) (2026-12-16)
**Decision:** Members can post a status: a photo or up to 200 characters on a brand-colour background. It disappears 24 hours after posting (`expires_at`; rows stay for moderation history). It is seen by people at the author's home gathering place and the author's accepted connections, never by blocked users. Posting follows the feed rules (`require_interaction`, and friends or warned members wait for review). Statuses can be reported; reports and statuses waiting for review show in the leader Review screen (target type `status`). Which statuses someone has seen is kept only on their phone, not on the server. Reels (short video) come next, once video storage is in place (owner chose this order).
**Note:** leader announcements already existed (decision record on feeds): leaders tick "Announcement" when posting, members are notified, and leaders can pin it.

## 076 — Reels (short videos) (2026-12-16)
**Decision:** Members can post reels of up to 30 seconds (upload up to 100 MB). The upload is kept only until the worker compresses it with ffmpeg (`process_reels`, every minute) to H.264/AAC MP4, at most 960 px on the long side and about 1 Mbit/s, so a reel is about 3-5 MB to watch on mobile data, plus a poster frame. Reels are visible to everyone signed up (like the gathering place feed), newest first, except blocked users. They support likes, reports, and review (friends and warned members wait for approval, as with posts). Videos are played only when on screen, and only the current one preloads.
**Storage:** for now videos are stored on the server disk (45 GB free, room for thousands of reels). Move `reels/` to S3 when the disk passes about 60% full.
**Server:** the API image now includes ffmpeg, and gunicorn uses threaded workers (`gthread`, `--timeout 120`) so slow mobile uploads don't time out.

## 077 — Members are activated by confirming their email (2026-12-21)
Owner decision. A new member becomes active as soon as they have a confirmed email: either at sign-up (email or Google sign-in) or later through the two-code email form ("Confirm my email" on Home). No leader approval is needed. The activation is recorded as an approved `MemberApproval` with no reviewer and reason "Email confirmed", and the usual "Welcome" notification is sent. A member a leader has rejected is never activated this way; their review stays with the leader. Members without an email still wait as pending, and leaders can still approve them or suspend anyone later. Code: `accounts/activation.py`.

## 078 — Class assignments, grades and to-do (2026-12-21)

Canvas-style graded work for classes (`learning.Assignment`, `learning.Submission`). Announcements and the class discussion already came from the course feed, so they were not rebuilt.
- **Assignments.** Teachers and gathering place leaders add them with instructions, an optional due date (Ghana time), points (1–1000) and an optional lesson. Drafts are hidden; publishing notifies enrolled learners (`Notification.Type.CLASS`).
- **Hand-in.** Enrolled learners hand in text (up to 20,000 characters) and/or an http(s) link, e.g. a shared document. There are no file uploads, which keeps data use low. A learner can change their work until it is graded; after that it is locked. Late work is accepted and marked late.
- **Grading.** Managers see every enrolled learner, handed in or not, and give a score from 0 to the assignment's points plus optional feedback. The first grade notifies the learner; grades can be corrected later without a second notification. Learners never see others' work.
- **Grades and to-do.** The learner's course page shows each assignment's status and a points total; the manage page's Learners tab shows each learner's assignments next to quiz results. `GET /api/learning/todo/` lists published work not yet handed in and, for teachers, work waiting for a grade; it shows on the Learn page.
- **Privacy.** Submissions are in "Download my data" and are deleted with the account.

## 079 — Hand-in files, rubrics and the class calendar (2026-12-21)

- **Files.** A hand-in can carry one file up to 10 MB: PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx) or a JPG/PNG/WebP photo. The type is checked from the file's contents, not its name. Office files must have the parts their format requires; the ZIP directory is read but never extracted. Photos are re-encoded to WebP, which strips EXIF/GPS. Files live in a separate `private` volume (`PRIVATE_MEDIA_ROOT`) that Caddy does not serve. They are downloaded only through `GET /api/assignments/<id>/submissions/<sub_id>/file/`, by the learner or the class's managers, as an attachment with `nosniff` and a sandbox CSP. Replacing a file, deleting the assignment or deleting the account removes it from disk. The `offsite` service mirrors the volume to S3 with `--delete`.
- **Rubrics.** An assignment can have up to 20 rows (description + points). The assignment's points become the rubric's total, and teachers grade by scoring each row. Learners see the rubric before handing in and the score for each row afterwards. A rubric is locked once any work has been graded with it.
- **Calendar.** `GET /api/learning/calendar/?start=&days=` (up to 62 days) lists class sessions and assignment due dates for classes the user is in, teaches or manages. Drafts are shown only to managers. The `/learn/calendar` page shows 4 weeks at a time, grouped by day, in Ghana time.
