# Two-way SMS access (eSMS Africa)

The eSMS Africa keyword callback supports free public event lookup and registration for callers whose number matches an onboarded Mingle Bible account. The SMS channel only lists published, free gathering-place and national Ghana events marked `friends_welcome`. Paid, ward and stake events are omitted. Registration uses `events.rules.register`.

mNotify remains the outbound provider for OTP and notification fallback SMS. eSMS Africa handles only two-way shortcode conversations and their replies.

## Commands

- `MINGLEBIBLE` or `MINGLEBIBLE HELP`: show instructions.
- `MINGLEBIBLE EVENTS`: list up to three events with short codes.
- `MINGLEBIBLE INFO <code>`: show an event's start time and venue.
- `MINGLEBIBLE JOIN <code>`: register for a listed event.
- `MINGLEBIBLE MY EVENTS`: list upcoming free public registrations.
- `MINGLEBIBLE CANCEL <code>`: cancel one of those registrations.
- `MINGLEBIBLE STATUS`: show the account's broad status.

The approved keyword is configurable with `ESMS_KEYWORD`. eSMS may strip the keyword before sending `body_without_keyword`; replies inside its conversation window can use just `EVENTS`, `INFO <code>`, `JOIN <code>`, `MY EVENTS`, `CANCEL <code>`, or `STATUS`. `STOP`, `START`, and `HELP` compliance actions are handled by eSMS and ignored by this handler. Status replies do not include leader notes or profile details. New members must complete sign-up in the PWA first; SMS does not collect profile or payment details.

## Callback and configuration

Set the eSMS Africa keyword webhook URL to `https://<domain>/api/sms/inbound/esms/`. Configure:

```dotenv
ESMS_API_KEY=<eSMS API key with two_way scope>
ESMS_WEBHOOK_SECRET=<account webhook signing secret>
ESMS_TWO_WAY_SERVICE_ID=<approved keyword service ID>
ESMS_KEYWORD=MINGLEBIBLE
```

The handler validates `X-Webhook-Signature` as HMAC-SHA256 over the raw request body, checks the configured service ID, ignores test/compliance events, and de-duplicates provider retries by message ID. It stores only the provider ID and reply state, not the sender or message body. The sender's phone is used to find the matching account, and event permissions are checked by the existing registration rules.

## Local preview without a provider

First migrate and seed the local database. In PowerShell, from `backend`:

```powershell
$env:DJANGO_DEBUG = "1"
python manage.py migrate
python manage.py seed_demo
```

The demo seed includes a free public event. Preview the event list to get its current code, then preview registration without credentials or network calls:

```bash
cd backend
python manage.py sms_preview +233241234567 EVENTS
python manage.py sms_preview +233241234567 INFO 1A2B3C4D
python manage.py sms_preview +233241234567 JOIN 1A2B3C4D
python manage.py sms_preview +233241234567 MY EVENTS
python manage.py sms_preview +233241234567 CANCEL 1A2B3C4D
python manage.py sms_preview +233241234567 STATUS
```

Preview mode rolls back registration changes. To create a registration in the local database, add `--apply`; it still does not send an SMS.

Test the full flow with eSMS Africa's sandbox before live setup. Their published Ghana Two-Way SMS fees currently list a USD 100 setup fee and USD 50 monthly keyword fee, plus inbound and outbound per-segment charges; the sender may also pay their normal SMS rate on a standard-rated code. Check live pricing and budget approval before requesting a keyword. [Two-Way SMS pricing and provisioning](https://docs.esmsafrica.io/docs/sms/two-way#billing) · [Webhook signature and sandbox](https://docs.esmsafrica.io/docs/api-reference/sms/two-way/webhooks).
