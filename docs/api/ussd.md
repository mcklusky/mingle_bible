# USSD (mNotify shared service)

The shared USSD callback supports a small, read-only event browser and registration for people who already have an active Mingle Bible account. It shows published, free gathering-place and national events marked as welcoming friends. Paid events and ward or stake events are omitted.

## Callback

Configure mNotify's callback URL as:

`https://<domain>/api/ussd/shared/<USSD_CALLBACK_TOKEN>/`

Set `USSD_CALLBACK_TOKEN` to a random secret of at least 32 bytes (hex is suitable). Set `USSD_SERVICE_CODE` to the exact shared code assigned by mNotify so the menu can remove that prefix from the submitted session path. Leave the token empty to keep this endpoint unavailable. The endpoint accepts the shared USSD JSON fields `msisdn`, `sequenceID`, `data`, and `timestamp`; it returns `msisdn`, `sequenceID`, `message`, `timestamp`, and `continueFlag`.

mNotify's [shared USSD callback specification](https://readthedocs.mnotify.com/) does not document request signing. The unguessable callback path is used as a bearer secret; keep it out of support tickets and public logs. Use HTTPS. Provision the shared USSD service with mNotify and test it on the assigned code before enabling it for members; [mNotify does not provide a shared USSD sandbox](https://mnotify.tawk.help/article/ussd-services).

## Menu

1. **Upcoming events** lists up to four public events.
2. Selecting an event shows its start time and venue.
3. **Register** uses the event registration rules for account status, capacity, waitlist, and approval.
4. **My registrations** lists upcoming free public registrations and lets the member cancel one.
5. **My status** shows whether sign-up is complete and the broad account state, without leader notes.

Registration is available only to a caller whose supplied MSISDN matches an existing onboarded account. The caller must use the phone associated with that account. New users are directed to sign up in the PWA. The USSD flow does not change account data or accept payment details.

The gateway must send the accumulated menu path in `data` (for example `1*2*1` for upcoming events, the second event, then register). When it prefixes the path with the shared code, configure the exact prefix in `USSD_SERVICE_CODE`.

## Local preview without mNotify

After migrating and seeding the local database (see [SMS local preview](sms-access.md#local-preview-without-a-provider)), preview each menu response without a shared code or provider credentials:

```bash
cd backend
python manage.py ussd_preview +233241234567
python manage.py ussd_preview +233241234567 1
python manage.py ussd_preview +233241234567 1*2
python manage.py ussd_preview +233241234567 1*2*1
python manage.py ussd_preview +233241234567 2
python manage.py ussd_preview +233241234567 2*1
python manage.py ussd_preview +233241234567 2*1*1
python manage.py ussd_preview +233241234567 3
```

Preview mode rolls back any registration changes. Add `--apply` to create a registration in the local database; it still makes no provider call.
