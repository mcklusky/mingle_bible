"""Who can see and manage which events, and the registration state machine."""
from django.db import transaction
from django.db.models import Q

from accounts.models import User
from accounts.permissions import EVENT_MANAGER_ROLES, Scope, scope_ids, wards_within
from org.models import Country, GatheringPlace, Stake

from .models import Event, Registration

A = Event.Audience
R = Registration.Status


class RegistrationError(Exception):
    pass


def managed_audiences(user):
    """{audience: queryset of org objects} whose events this user may create and run."""
    ids = scope_ids(user, EVENT_MANAGER_ROLES)
    countries = ids[Scope.COUNTRY]
    return {
        A.WARD: wards_within(ids),
        A.STAKE: Stake.objects.filter(Q(id__in=ids[Scope.STAKE]) | Q(region__country_id__in=countries)),
        A.GATHERING_PLACE: GatheringPlace.objects.filter(
            Q(id__in=ids[Scope.GATHERING_PLACE]) | Q(stakes__region__country_id__in=countries)
        ).distinct(),
        A.NATIONAL: Country.objects.filter(id__in=countries),
    }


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
        )
    return (listed & audience) | manage_q(user)


def confirmed_count(event):
    return event.registrations.filter(status=R.CONFIRMED).count()


def _has_space(event):
    return event.capacity is None or confirmed_count(event) < event.capacity


def register(event_id, user, now):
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
        reg = reg or Registration(event=event, user=user)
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
        return reg


def _promote_waitlist(event):
    # Waitlist order = time the person joined it (updated_at is set when status became waitlist).
    nxt = event.registrations.filter(status=R.WAITLIST).order_by("updated_at").first()
    if nxt and _has_space(event):
        nxt.status = R.CONFIRMED
        nxt.save(update_fields=["status", "updated_at"])
