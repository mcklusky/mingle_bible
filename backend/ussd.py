"""Read public events and register an existing member through mNotify shared USSD."""
import hmac
import json
import re

from django.conf import settings
from django.http import JsonResponse
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt

from accounts.models import User
from accounts.otp import OTPError, normalize_phone
from events import rules
from events.models import Event, Registration
from org.models import Country


def _choices(raw):
    """mNotify may send the session path, or a shared-code prefix followed by that path."""
    value = str(raw or "").strip()
    if len(value) > 128:
        return ["__invalid__"]
    service_code = settings.USSD_SERVICE_CODE.strip()
    if service_code and value.startswith(service_code):
        value = value[len(service_code):]
    elif "#" in value:
        value = value.rsplit("#", 1)[-1]
    value = value.strip("#")
    parts = [part for part in re.split(r"[*#\s]+", value.strip("*# ")) if part]
    return parts if len(parts) <= 3 else ["__invalid__"]


def _public_event_query():
    """Free public Ghana events visible to a caller without a signed-in app session."""
    query = Event.objects.filter(
        status=Event.Status.PUBLISHED,
        friends_welcome=True,
        price__isnull=True,
        ends_at__gte=timezone.now(),
        audience_scope=Event.Audience.GATHERING_PLACE,
        gathering_place__stakes__region__country__code="GH",
    )
    ghana = Country.objects.filter(code="GH").values_list("id", flat=True).first()
    if ghana:
        query = query | Event.objects.filter(
            status=Event.Status.PUBLISHED,
            friends_welcome=True,
            price__isnull=True,
            ends_at__gte=timezone.now(),
            audience_scope=Event.Audience.NATIONAL,
            audience_scope_id=ghana,
        )
    return query.select_related("gathering_place").distinct().order_by("starts_at", "id")


def _public_events():
    return list(_public_event_query()[:5])


def _my_public_registrations(user):
    if not user or not user.membership_type:
        return []
    return list(
        Registration.objects.filter(
            user=user,
            status__in=Registration.ACTIVE,
            event__in=_public_event_query(),
        ).select_related("event__gathering_place").order_by("event__starts_at", "id")[:4]
    )


def _format_event(event):
    when = timezone.localtime(event.starts_at).strftime("%a %d %b, %H:%M")
    place = event.venue_name or event.gathering_place.name
    title = re.sub(r"\s+", " ", event.title).strip()
    place = re.sub(r"\s+", " ", place).strip()
    return f"{title[:48]}\n{when}\n{place[:48]}"


def _short_title(event):
    return re.sub(r"\s+", " ", event.title).strip()[:20]


def _registrations_menu(rows):
    if not rows:
        return "No upcoming public registrations."
    items = [f"{i}. {_short_title(reg.event)} {_event_status(reg.status)}" for i, reg in enumerate(rows, 1)]
    return "My registrations\n" + "\n".join(items) + "\n0 Back"


def _event_status(status):
    return {"confirmed": "In", "pending": "Pending", "waitlist": "Waitlist"}.get(status, status)


def _account_status(phone):
    user = User.objects.filter(phone=phone).first()
    if user is None or not user.membership_type:
        return "No completed sign-up found for this phone. Sign up in the Mingle Bible app."
    return {
        User.Status.PENDING: "Membership is waiting for leader approval.",
        User.Status.ACTIVE: "Your account is active.",
        User.Status.LIMITED: "Your account has limited access.",
        User.Status.SUSPENDED: "Your account is suspended. Contact your leader.",
    }.get(user.status, "Your account is unavailable. Contact your leader.")


def _reply(request_data, message, end=False):
    message = str(message).replace("\r\n", "\n").replace("\r", "\n").replace("\n", "\r\n")
    if len(message) > 160:
        message = message[:160].rstrip("\r\n")
    return {
        "msisdn": request_data["msisdn"],
        "sequenceID": request_data["sequenceID"],
        "message": message,
        "timestamp": request_data["timestamp"],
        "continueFlag": 1 if end else 0,
    }


@method_decorator(csrf_exempt, name="dispatch")
class SharedUSSD(View):
    """mNotify shared USSD callback. The random URL token is required because mNotify's
    shared USSD callback schema does not document request signing.
    """

    http_method_names = ["post"]

    def post(self, request, token):
        expected = settings.USSD_CALLBACK_TOKEN
        if not expected or not hmac.compare_digest(str(token).encode("utf-8"), expected.encode("utf-8")):
            return JsonResponse({"detail": "Not found."}, status=404)
        if len(request.body) > 4096:
            return JsonResponse({"detail": "USSD request is too large."}, status=413)
        try:
            data = json.loads(request.body)
            if not isinstance(data, dict):
                raise ValueError
            msisdn = str(data["msisdn"])
            sequence = str(data["sequenceID"])
            timestamp = str(data["timestamp"])
            if len(msisdn) > 32 or len(sequence) > 64 or len(timestamp) > 64:
                raise ValueError
            phone = normalize_phone(msisdn)
            choices = _choices(data.get("data", ""))
        except (ValueError, TypeError, KeyError, OTPError):
            return JsonResponse({"detail": "Invalid USSD request."}, status=400)

        context = {"msisdn": msisdn, "sequenceID": sequence, "timestamp": timestamp}
        if choices == ["__invalid__"]:
            return JsonResponse(_reply(context, "Please restart the menu and choose one listed option.", end=True))
        if not choices or choices[0] == "0":
            return JsonResponse(_reply(context, "Mingle Bible\n1 Events\n2 My registrations\n3 My status\n0 Exit", end=bool(choices)))
        if choices[0] == "3":
            return JsonResponse(_reply(context, _account_status(phone), end=True))
        if choices[0] == "2":
            user = User.objects.filter(phone=phone).first()
            registrations = _my_public_registrations(user)
            if len(choices) == 1:
                return JsonResponse(_reply(context, _registrations_menu(registrations)))
            if choices[1] == "0":
                return JsonResponse(_reply(context, "Mingle Bible\n1 Events\n2 My registrations\n3 My status\n0 Exit"))
            try:
                selected = int(choices[1])
                if selected < 1:
                    raise ValueError
                registration = registrations[selected - 1]
            except (ValueError, IndexError):
                return JsonResponse(_reply(context, _registrations_menu(registrations)))
            if len(choices) == 2:
                return JsonResponse(_reply(context, f"{_format_event(registration.event)}\nStatus: {_event_status(registration.status)}\n1 Cancel\n0 Back"))
            if choices[2] == "0":
                return JsonResponse(_reply(context, _registrations_menu(registrations)))
            if choices[2] != "1":
                return JsonResponse(_reply(context, "Choose 1 to cancel, or 0 Back."))
            try:
                rules.cancel_registration(registration.event_id, user)
            except rules.RegistrationError as exc:
                return JsonResponse(_reply(context, str(exc), end=True))
            return JsonResponse(_reply(context, "Registration cancelled.", end=True))

        if choices[0] != "1":
            return JsonResponse(_reply(context, "Choose 1 Events, 2 My registrations, 3 My status, or 0 Exit."))

        # Keep selection indices aligned with the four options shown to callers.
        events = _public_events()[:4]
        if len(choices) == 1:
            if not events:
                return JsonResponse(_reply(context, "No upcoming public events yet. Please check again later.", end=True))
            rows = [f"{i}. {_short_title(event)}" for i, event in enumerate(events[:4], 1)]
            return JsonResponse(_reply(context, "Upcoming events\n" + "\n".join(rows) + "\n0 Back"))

        try:
            if choices[1] == "0":
                return JsonResponse(_reply(context, "Mingle Bible\n1 Events\n2 My registrations\n3 My status\n0 Exit"))
            selected = int(choices[1])
            if selected < 1:
                raise ValueError
            index = selected - 1
            event = events[index]
        except (ValueError, IndexError):
            return JsonResponse(_reply(context, "That event choice is unavailable.\n1 Events\n2 My registrations\n3 My status\n0 Exit"))

        if len(choices) == 2:
            return JsonResponse(_reply(context, f"{_format_event(event)}\n1 Register\n0 Back"))
        if choices[2] == "0":
            rows = [f"{i}. {_short_title(item)}" for i, item in enumerate(events[:4], 1)]
            return JsonResponse(_reply(context, "Upcoming events\n" + "\n".join(rows) + "\n0 Back"))
        if choices[2] != "1":
            return JsonResponse(_reply(context, "Choose 1 to register, or 0 Back."))

        user = User.objects.filter(phone=phone).first()
        if user is None or not user.membership_type:
            return JsonResponse(_reply(context, "Create an account in the Mingle Bible app before registering.", end=True))
        try:
            registration = rules.register(event.pk, user, timezone.now())
        except rules.RegistrationError as exc:
            return JsonResponse(_reply(context, str(exc), end=True))
        labels = {
            "confirmed": "Registration confirmed.",
            "pending": "Registration sent for leader approval.",
            "waitlist": "Added to the event waitlist.",
        }
        return JsonResponse(_reply(context, labels.get(registration.status, "Registration updated."), end=True))
