"""Who can see and manage which events, and the registration state machine."""
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Q

from accounts.models import User
from accounts.permissions import EVENT_MANAGER_ROLES, scoped_places

from notifications import triggers

from .models import CheckIn, Event, Registration

A = Event.Audience
R = Registration.Status


class RegistrationError(Exception):
    pass


class CheckInError(Exception):
    """code is part of the API contract (docs/api/check-in.md); member is set when we know who was scanned."""

    def __init__(self, code, detail, member=None, registration_status=None):
        super().__init__(detail)
        self.code, self.detail, self.member, self.registration_status = code, detail, member, registration_status


# Check-in window around the event, so early arrivals and late scans still work.
CHECK_IN_OPENS_BEFORE = timedelta(hours=2)
CHECK_IN_CLOSES_AFTER = timedelta(hours=2)
CHECK_IN_ELIGIBLE_USERS = (User.Status.ACTIVE, User.Status.LIMITED)


def managed_audiences(user):
    """{audience: queryset of org objects} whose events this user may create and run."""
    return scoped_places(user, EVENT_MANAGER_ROLES)


def manage_q(user):
    q = Q(pk__in=[])
    for audience, objs in managed_audiences(user).items():
        q |= Q(audience_scope=audience, audience_scope_id__in=objs.values("id"))
    return q


def can_manage_audience(user, audience, scope_id):
    return managed_audiences(user)[audience].filter(id=scope_id).exists()


def visible_q(user):
    """Events the user may see (permission matrix: public = gathering place and national)."""
    listed = Q(status__in=[Event.Status.PUBLISHED, Event.Status.CANCELLED])
    public = Q(audience_scope__in=[A.GATHERING_PLACE, A.NATIONAL])
    if user.membership_type == User.Membership.FRIEND:
        audience = public & Q(friends_welcome=True)
    elif user.status == User.Status.PENDING or user.ward_id is None:
        audience = public  # pending members see public events only (04-User-Flows 1)
    else:
        audience = public | Q(audience_scope=A.WARD, audience_scope_id=user.ward_id) | Q(
            audience_scope=A.STAKE, audience_scope_id=user.ward.stake_id
        ) | Q(audience_scope=A.REGION, audience_scope_id=user.ward.stake.region_id)
    return (listed & audience) | manage_q(user)


def confirmed_count(event):
    return event.registrations.filter(status=R.CONFIRMED).count()


def _has_space(event):
    return event.capacity is None or confirmed_count(event) < event.capacity


def register(event_id, user, now, pickup_point=""):
    """Register the user. Idempotent for an existing active registration."""
    with transaction.atomic():
        event = Event.objects.select_for_update().get(pk=event_id)  # serializes capacity checks per event
        if event.status != Event.Status.PUBLISHED:
            raise RegistrationError("This event is not open for registration.")
        if now >= event.registration_closes_at:
            raise RegistrationError("Registration has closed.")
        if user.status == User.Status.PENDING:
            raise RegistrationError("You can register once your membership is approved.")
        if user.status != User.Status.ACTIVE and user.status != User.Status.LIMITED:
            raise RegistrationError("Your account can't register for events right now.")
        reg = Registration.objects.filter(event=event, user=user).first()
        if reg and reg.status in Registration.ACTIVE:
            return reg
        if reg and reg.status == R.REJECTED:
            raise RegistrationError("Your registration for this event was declined.")
        pickup_point = (pickup_point or "").strip()
        if event.pickup_points and pickup_point not in event.pickup_points:
            raise RegistrationError("Choose where you'll be picked up.")
        reg = reg or Registration(event=event, user=user)
        reg.pickup_point = pickup_point if event.pickup_points else ""
        if event.requires_approval:
            reg.status = R.PENDING
        else:
            reg.status = R.CONFIRMED if _has_space(event) else R.WAITLIST
        reg.approved_by = None
        reg.save()
        return reg


def cancel_registration(event_id, user):
    with transaction.atomic():
        event = Event.objects.select_for_update().get(pk=event_id)
        reg = Registration.objects.filter(event=event, user=user, status__in=Registration.ACTIVE).first()
        if reg is None:
            raise RegistrationError("You are not registered for this event.")
        was_confirmed = reg.status == R.CONFIRMED
        reg.status = R.CANCELLED
        reg.save(update_fields=["status", "updated_at"])
        if was_confirmed:
            _promote_waitlist(event)
        return reg


def decide(event_id, reg_id, leader, approve):
    """Leader decision on a pending registration. Approved goes to waitlist if the event is full."""
    with transaction.atomic():
        event = Event.objects.select_for_update().get(pk=event_id)
        reg = Registration.objects.filter(event=event, pk=reg_id, status=R.PENDING).first()
        if reg is None:
            raise RegistrationError("This registration is not waiting for a decision.")
        if approve:
            reg.status = R.CONFIRMED if _has_space(event) else R.WAITLIST
        else:
            reg.status = R.REJECTED
        reg.approved_by = leader
        reg.save(update_fields=["status", "approved_by", "updated_at"])
        triggers.registration_changed(reg)
        return reg


def _promote_waitlist(event):
    # Waitlist order = time the person joined it (updated_at is set when status became waitlist).
    nxt = event.registrations.filter(status=R.WAITLIST).order_by("updated_at").first()
    if nxt and _has_space(event):
        nxt.status = R.CONFIRMED
        nxt.save(update_fields=["status", "updated_at"])
        triggers.registration_changed(nxt)
        return True
    return False


def fill_from_waitlist(event_id):
    """After capacity was raised or removed: confirm waitlisted people, oldest first, while seats are free."""
    with transaction.atomic():
        event = Event.objects.select_for_update().get(pk=event_id)
        while _promote_waitlist(event):
            pass


def check_in(event_id, leader, now, method, *, token=None, registration_id=None):
    """
    Check a member in by QR token or registration id. Returns (CheckIn, created).
    Caller must already have confirmed the leader manages the event.
    The event row lock serializes check-ins per event; the unique constraints back it up.
    """
    with transaction.atomic():
        event = Event.objects.select_for_update().get(pk=event_id)
        if event.status != Event.Status.PUBLISHED:
            raise CheckInError("event_not_open", "Check-in is only open for published events.")
        if not event.starts_at - CHECK_IN_OPENS_BEFORE <= now <= event.ends_at + CHECK_IN_CLOSES_AFTER:
            raise CheckInError("event_not_open", "Check-in opens 2 hours before the event and closes 2 hours after.")

        regs = Registration.objects.select_related("user__ward").filter(event=event)
        if method == CheckIn.Method.QR:
            member = User.objects.filter(qr_token=token).first() if token else None
            if member is None:
                raise CheckInError("invalid_qr", "This QR code is not valid. Ask the person to refresh their code.")
            reg = regs.filter(user=member).first()
        else:
            reg = regs.filter(pk=registration_id).first()
            member = reg.user if reg else None
        if reg is None:
            raise CheckInError("not_registered", "This person is not registered for this event.", member)
        if member.status not in CHECK_IN_ELIGIBLE_USERS:
            raise CheckInError("member_not_eligible", "This account can't be checked in. Speak to a leader.", member)

        existing = CheckIn.objects.filter(registration=reg).first()
        if existing:
            return existing, False
        if reg.status != Registration.Status.CONFIRMED:
            raise CheckInError(
                "registration_not_confirmed", f"Registration is {reg.status}, not confirmed.", member, reg.status
            )
        try:
            with transaction.atomic():  # savepoint, so a lost race doesn't poison the outer transaction
                return CheckIn.objects.create(
                    registration=reg, event=event, user=member, checked_in_at=now, checked_in_by=leader, method=method
                ), True
        except IntegrityError:
            return CheckIn.objects.get(registration=reg), False


def walk_in_check_in(event_id, leader, now, token):
    """Register and check in a QR holder at the door, under the event capacity lock."""
    with transaction.atomic():
        event = Event.objects.select_for_update().get(pk=event_id)
        if event.status != Event.Status.PUBLISHED:
            raise CheckInError("event_not_open", "Check-in is only open for published events.")
        if not event.starts_at - CHECK_IN_OPENS_BEFORE <= now <= event.ends_at + CHECK_IN_CLOSES_AFTER:
            raise CheckInError("event_not_open", "Check-in opens 2 hours before the event and closes 2 hours after.")

        member = User.objects.filter(qr_token=token).first() if token else None
        if member is None:
            raise CheckInError("invalid_qr", "This QR code is not valid. Ask the person to refresh their code.")
        if member.status not in CHECK_IN_ELIGIBLE_USERS:
            raise CheckInError("member_not_eligible", "This account can't be checked in. Speak to a leader.", member)
        if not visible_q(member).filter(pk=event.pk).exists():
            raise CheckInError("event_not_available", "This person isn't eligible to attend this event.", member)

        reg = Registration.objects.filter(event=event, user=member).first()
        if reg and reg.status == R.CONFIRMED:
            return (*check_in(event.pk, leader, now, CheckIn.Method.QR, token=token), False)
        if reg and CheckIn.objects.filter(registration=reg).exists():
            return CheckIn.objects.get(registration=reg), False, False
        if reg and reg.status in (R.PENDING, R.WAITLIST, R.REJECTED):
            raise CheckInError(
                "registration_not_confirmed", f"Registration is {reg.status}, not confirmed.", member, reg.status
            )
        if event.requires_approval or event.pickup_points:
            detail = "This event needs registration details or leader approval before check-in."
            raise CheckInError("walk_in_unavailable", detail, member)
        if not _has_space(event):
            raise CheckInError("event_full", "This event is at capacity. The person can't be added as a walk-in.", member)

        reg = reg or Registration(event=event, user=member)
        reg.status = R.CONFIRMED
        reg.pickup_point = ""
        reg.approved_by = None
        reg.save()
        ci, created = check_in(event.pk, leader, now, CheckIn.Method.QR, token=token)
        return ci, created, True
