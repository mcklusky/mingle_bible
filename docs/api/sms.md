# SMS delivery (mNotify)

Outgoing SMS uses mNotify BMS Quick SMS for login codes and notification fallbacks. Incoming SMS commands are not included with mNotify; its published API documentation does not describe an inbound SMS webhook. The two-way command flow uses eSMS Africa and is documented in [Two-way SMS access](sms-access.md). USSD access is documented separately in [USSD](ussd.md).

## Configure

Set these server environment variables:

```dotenv
MNOTIFY_API_KEY=<API key>
MNOTIFY_SMS_SENDER=<approved sender ID>
```

The sender ID must be 11 characters or fewer. Register and get approval for it in mNotify before sending. For OTP messages, register the sender as an OTP sender and set its OTP URL to the app's login page; mNotify rejects OTP traffic through ordinary, unapproved sender IDs. The application tags login codes as OTP traffic. mNotify documents a separate charge for OTP campaigns, so check current pricing and balance before enabling SMS login.

Switch the login channel with `OTP_CHANNEL=sms`. Notification SMS fallbacks use the same configured sender. Keep `OTP_CHANNEL=email` for the email pilot until the provider account, sender, and a live phone delivery have been checked.

## Behavior

- If SMS is missing configuration, local debug runs log a message for development. Outside debug, login-code requests fail with a service-unavailable response rather than claiming the code was delivered.
- Provider request failures do not log the API key, message body, or recipient. Notification delivery retries on provider exceptions through the existing outbox worker.
- Ghana E.164 numbers are converted to local format for mNotify's Quick SMS recipient field.
- The API key is sent over HTTPS in the provider's documented query parameter. Do not enable HTTP request logging that records query strings for outbound calls.

See the [mNotify SMS API](https://readthedocs.mnotify.com/sms/quick) and [sender ID approval guidance](https://mnotify.tawk.help/article/new-how-to-register-a-sender-id).
