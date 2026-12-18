"""Create notifications (notify) and deliver them (deliver_pending, send_due_reminders), run from notify_tick."""
import json
import logging
import re
import threading
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from common.sms import SMSDeliveryError, send_sms

from .models import EventReminder, Notification, PushSubscription

log = logging.getLogger(__name__)
T = Notification.Type
BATCH = 200


def notify(users, type, title, body="", link="", sms_fallback=False, delivered_at=None):
    """Queue one notification per user. `users`: iterable of User or a queryset.
    delivered_at: set when it was already pushed some other way, so notify_tick skips it."""
    rows = [
        Notification(user=u, type=type, title=title[:120], body=body[:300], link=link, sms_fallback=sms_fallback,
                     delivered_at=delivered_at)
        for u in users
    ]
    Notification.objects.bulk_create(rows, batch_size=500)
    return len(rows)


# ---------- delivery ----------

def _push(sub, payload, ttl=24 * 3600, urgent=False):
    """Returns True if delivered. Deletes subscriptions the push service says are gone."""
    from pywebpush import WebPushException, webpush

    try:
        webpush(
            subscription_info={"endpoint": sub.endpoint, "keys": sub.keys},
            data=payload,
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": settings.VAPID_SUBJECT},
            ttl=ttl,
            headers={"Urgency": "high"} if urgent else None,
            timeout=5,
        )
        return True
    except WebPushException as e:
        code = getattr(e.response, "status_code", None)
        if code in (404, 410):
            sub.delete()
        else:
            log.warning("push failed (%s) for subscription %s", code, sub.pk)
        return False


def push_now(user, payload, ttl):
    """Push straight away (calls can't wait for notify_tick). Returns True if any device got it."""
    if not settings.VAPID_PRIVATE_KEY:
        return False
    data = json.dumps(payload)
    return any([_push(s, data, ttl=ttl, urgent=True) for s in PushSubscription.objects.filter(user=user)])


def push_in_background(users, payload, ttl):
    """Push to many people without holding up the request (one slow push service must not stall it)."""
    if not settings.VAPID_PRIVATE_KEY:
        return
    subs = list(PushSubscription.objects.filter(user__in=users))
    data = json.dumps(payload)

    def run():
        from django.db import connection

        try:
            # shortcut: one thread pushing in a loop; move to the worker queue if groups reach thousands.
            for s in subs:
                _push(s, data, ttl=ttl, urgent=True)
        finally:
            connection.close()

    threading.Thread(target=run, name="push", daemon=True).start()


def deliver_pending(now=None):
    """Push (and SMS where allowed) every undelivered notification. Safe to run in overlapping processes."""
    now = now or timezone.now()
    push_on = bool(settings.VAPID_PRIVATE_KEY)
    delivered = 0
    while True:
        with transaction.atomic():
            batch = list(
                Notification.objects.select_for_update(skip_locked=True)
                .filter(delivered_at__isnull=True)
                .select_related("user")
                .order_by("created_at")[:BATCH]
            )
            if not batch:
                return delivered
            subs = {}
            if push_on:
                for s in PushSubscription.objects.filter(user__in={n.user_id for n in batch}):
                    subs.setdefault(s.user_id, []).append(s)
            for n in batch:
                payload = json.dumps({"title": n.title, "body": n.body, "link": n.link})
                n.sent_push = any([_push(s, payload) for s in subs.get(n.user_id, [])])
                if n.sms_fallback and not n.sent_push and n.user.phone and n.user.sms_event_updates:
                    try:
                        n.sent_sms = send_sms(n.user.phone, f"Mingle Bible: {n.title}. {n.body}"[:160])
                    except SMSDeliveryError as exc:
                        # Finish this outbox row even when the provider rejects the SMS;
                        # an in-app notification remains available and the batch can proceed.
                        log.warning("SMS fallback failed for notification %s (%s).", n.pk, type(exc).__name__)
                n.delivered_at = now
            Notification.objects.bulk_update(batch, ["sent_push", "sent_sms", "delivered_at"])
            delivered += len(batch)


# ---------- event reminders ----------

REMINDERS = [(EventReminder.Kind.TWO_HOURS, timedelta(hours=2)), (EventReminder.Kind.DAY_BEFORE, timedelta(hours=24))]


def send_sunday_cfm(now=None):
    """Sunday 8 am to noon (Accra time): one Come Follow Me reminder to every active member, once per Sunday."""
    from accounts.models import User

    local = timezone.localtime(now or timezone.now())
    if local.weekday() != 6 or not 8 <= local.hour < 12:
        return 0
    from common.come_follow_me import current_week

    lesson = current_week(local.date())  # cached; looked up before taking row locks
    if lesson and lesson["upcoming"]:
        lesson = None
    with transaction.atomic():
        # lock the user rows so two overlapping ticks can't both send
        users = list(User.objects.select_for_update().filter(status=User.Status.ACTIVE))
        if Notification.objects.filter(type=T.COME_FOLLOW_ME, created_at__date=local.date()).exists():
            return 0
        title = f"Come, Follow Me: {lesson['title']}" if lesson else "Come, Follow Me this Sunday 📖"
        body = f"{lesson['reading']} · Take a few minutes with it before church." if lesson else "Take a few minutes with this week's lesson before church."
        return notify(users, T.COME_FOLLOW_ME, title, body, "/learn")


def send_conference_reminders(now=None):
    """The day before General Conference or a worldwide devotional, from 9 am (Accra time): one reminder to
    every active member per event."""
    from accounts.models import User
    from common.church_broadcasts import upcoming

    local = timezone.localtime(now or timezone.now())
    if not 9 <= local.hour < 21:
        return 0
    tomorrow = (local + timedelta(days=1)).date().isoformat()
    sent = 0
    for e in upcoming(local.date()):  # cached; read before taking row locks
        if not re.search(r"conference|devotional", e["title"], re.I) or e["start"] != tomorrow:  # not RootsTech
            continue
        title = f"Tomorrow: {e['title']}"
        when = f" Sessions start at {e['time']} Utah time." if e["time"] else ""
        who = User.objects.filter(status=User.Status.ACTIVE)
        if "relief society" in e["title"].lower():
            who = who.filter(gender="female")  # members who haven't said get none
        with transaction.atomic():
            users = list(who.select_for_update())
            if Notification.objects.filter(type=T.CHURCH_BROADCAST, title=title).exists():
                continue
            sent += notify(users, T.CHURCH_BROADCAST, title, f"Watch it live online with the Church.{when}", "/events")
    return sent


def send_due_reminders(now=None):
    """Queue 24 h and 2 h reminders for confirmed registrants. Each (event, kind) is sent at most once;
    if both are due (event created late), only the 2 h one goes out."""
    from events.models import Event, Registration

    now = now or timezone.now()
    due = Event.objects.filter(
        status=Event.Status.PUBLISHED, starts_at__gt=now, starts_at__lte=now + timedelta(hours=24)
    ).select_related("gathering_place")
    sent = 0
    for event in due:
        for kind, lead in REMINDERS:
            if event.starts_at - lead > now:
                continue
            try:
                with transaction.atomic():
                    EventReminder.objects.create(event=event, kind=kind)
                    if kind == EventReminder.Kind.TWO_HOURS:  # the day-before one is now pointless
                        EventReminder.objects.get_or_create(event=event, kind=EventReminder.Kind.DAY_BEFORE)
                    users = [r.user for r in event.registrations.filter(status=Registration.Status.CONFIRMED).select_related("user")]
                    when = timezone.localtime(event.starts_at).strftime("%a %d %b, %H:%M")
                    sent += notify(users, T.EVENT_REMINDER, f"Reminder: {event.title}", f"{when} at {event.venue_name or event.gathering_place.name}",
                                   f"/events/{event.id}", sms_fallback=True)
            except IntegrityError:
                pass  # already sent
            break  # at most one reminder per event per run
    return sent
