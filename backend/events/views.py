from datetime import datetime, time, timedelta
from io import BytesIO

from django.db import transaction
from django.db.models import BooleanField, Case, Count, OuterRef, Q, Subquery, Value, When
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.text import slugify
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOnboarded
from common.images import replace_image
from moderation.models import audit
from notifications import triggers
from notifications.models import Notification
from notifications.service import notify

from accounts.qr import token_from_payload

from . import reports, rules
from .models import AgendaItem, CheckIn, Event, Payment, Registration
from org.models import GatheringPlace
from .serializers import (
    CheckInMemberSerializer,
    CheckInSearchSerializer,
    CoverSerializer,
    DecisionSerializer,
    EventSerializer,
    AgendaItemSerializer,
    ManualCheckInSerializer,
    PaySerializer,
    RegistrationSerializer,
    ScanSerializer,
)

CHECK_IN_ERROR_STATUS = {"invalid_qr": 400}  # everything else is a 409: valid request, wrong state


class EventPage(PageNumberPagination):
    page_size = 20


def day_param(request, name, end_of_day=False):
    raw = request.query_params.get(name)
    if raw is None:
        return None
    d = parse_date(raw)
    if d is None:
        raise ValidationError({name: "Use YYYY-MM-DD."})
    return timezone.make_aware(datetime.combine(d, time.max if end_of_day else time.min))


class EventViewSet(mixins.CreateModelMixin, mixins.UpdateModelMixin, viewsets.ReadOnlyModelViewSet):
    """
    GET  /api/events/                 upcoming events I can see (?from=&to= dates, ?mine=1, ?audience=ward|stake|...)
    POST /api/events/                 create (leaders, within their scope)
    GET/PATCH /api/events/<id>/
    POST /api/events/<id>/cancel/     leader
    PUT  /api/events/<id>/cover/      leader, multipart cover_image
    POST /api/events/<id>/register/   ·  POST /api/events/<id>/unregister/
    GET  /api/events/<id>/registrations/?status=   leader
    POST /api/events/<id>/registrations/<reg_id>/decision/  {approve}   leader
    POST /api/events/<id>/check-in/ {payload}  |  POST .../check-in/manual/ {registration_id}
    GET  /api/events/<id>/check-in/search/?q=   leader; see docs/api/check-in.md
    GET  /api/events/<id>/report/  ·  GET /api/events/<id>/export/ (CSV)   leader; see docs/api/reports.md
    """

    serializer_class = EventSerializer
    permission_classes = [IsAuthenticated, IsOnboarded]
    pagination_class = EventPage
    http_method_names = ["get", "post", "patch", "put"]

    def base_queryset(self):
        user = self.request.user
        return (
            Event.objects.filter(rules.visible_q(user))
            .select_related("gathering_place", "created_by")
            .annotate(
                confirmed_count=Count("registrations", filter=Q(registrations__status=Registration.Status.CONFIRMED)),
                my_registration=Subquery(
                    Registration.objects.filter(event=OuterRef("pk"), user=user).values("status")[:1]
                ),
                my_payment=Subquery(
                    Payment.objects.filter(registration__event=OuterRef("pk"), registration__user=user).values("status")[:1]
                ),
                can_manage=Case(When(rules.manage_q(user), then=Value(True)), default=Value(False), output_field=BooleanField()),
            )
            .order_by("starts_at", "id")  # aggregate queries drop Meta.ordering; pages must be stable
        )

    def get_queryset(self):
        qs = self.base_queryset()
        if self.action != "list":
            return qs
        p = self.request.query_params
        start, end = day_param(self.request, "from"), day_param(self.request, "to", end_of_day=True)
        qs = qs.filter(ends_at__gte=start or timezone.now())
        if end:
            qs = qs.filter(starts_at__lte=end)
        if p.get("mine") == "1":
            mine = Registration.objects.filter(user=self.request.user, status__in=Registration.ACTIVE)
            qs = qs.filter(pk__in=mine.values("event"))
        if p.get("kind") in Event.Kind.values:
            qs = qs.filter(kind=p["kind"])
        if p.get("audience") in Event.Audience.values:
            qs = qs.filter(audience_scope=p["audience"])
        return qs

    def managed_event(self):
        """The URL's event, only if the user manages it; 404 otherwise so private events are not revealed."""
        return get_object_or_404(Event.objects.filter(rules.manage_q(self.request.user)), pk=self.kwargs["pk"])

    def create(self, request, *args, **kwargs):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        event = s.save(created_by=request.user)
        return Response(self.get_serializer(self.base_queryset().get(pk=event.pk)).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        event = self.managed_event()
        s = self.get_serializer(event, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        if "capacity" in s.validated_data:
            rules.fill_from_waitlist(event.pk)
        return Response(self.get_serializer(self.base_queryset().get(pk=event.pk)).data)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        event = self.managed_event()
        if event.status in (Event.Status.CANCELLED, Event.Status.COMPLETED):
            return Response({"detail": "This event is already closed."}, status=status.HTTP_409_CONFLICT)
        event.status = Event.Status.CANCELLED
        event.save(update_fields=["status", "updated_at"])
        audit(request, "event_cancelled", event, title=event.title)
        triggers.event_cancelled(event)
        return Response(self.get_serializer(self.base_queryset().get(pk=event.pk)).data)

    @action(detail=True, methods=["put"], parser_classes=[MultiPartParser])
    def cover(self, request, pk=None):
        event = self.managed_event()
        s = CoverSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        replace_image(event, "cover_image", s.validated_data["cover_image"])
        return Response(self.get_serializer(self.base_queryset().get(pk=event.pk)).data)

    @action(detail=True, methods=["post"])
    def register(self, request, pk=None):
        event = self.get_object()  # visibility check
        try:
            reg = rules.register(event.pk, request.user, timezone.now(), request.data.get("pickup_point", ""))
        except rules.RegistrationError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"status": reg.status})

    @action(detail=True, methods=["get", "put"])
    def agenda(self, request, pk=None):
        """GET /api/events/<id>/agenda/ · PUT (leader) replaces the whole programme: [{starts_at, ends_at?, title, speaker?, room?}]"""
        if request.method == "GET":
            return Response(AgendaItemSerializer(self.get_object().agenda.all(), many=True).data)
        event = self.managed_event()
        s = AgendaItemSerializer(data=request.data, many=True, context={"event": event})
        s.is_valid(raise_exception=True)
        if len(s.validated_data) > 60:
            return Response({"detail": "Keep the programme to 60 items."}, status=400)
        with transaction.atomic():
            event.agenda.all().delete()
            AgendaItem.objects.bulk_create([AgendaItem(event=event, **d) for d in s.validated_data])
        return Response(AgendaItemSerializer(event.agenda.all(), many=True).data)

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        """POST /api/events/<id>/pay/ {reference, payer_phone}: I sent MoMo, here is the transaction ID."""
        event = self.get_object()
        reg = Registration.objects.filter(event=event, user=request.user, status__in=Registration.ACTIVE).first()
        if not event.price or reg is None:
            return Response({"detail": "Register first. Only paid events take payments."}, status=400)
        s = PaySerializer(data=request.data)
        s.is_valid(raise_exception=True)
        ref = s.validated_data["reference"]
        existing = getattr(reg, "payment", None)
        if existing and existing.status == Payment.Status.CONFIRMED:
            return Response({"detail": "Your payment is already confirmed."}, status=400)
        if Payment.objects.filter(registration__event=event, reference__iexact=ref).exclude(registration=reg).exists():
            return Response({"reference": ["This transaction ID was already used for this event."]}, status=400)
        Payment.objects.update_or_create(registration=reg, defaults=dict(
            amount=event.price, method=Payment.Method.MOMO, reference=ref,
            payer_phone=s.validated_data.get("payer_phone", ""), status=Payment.Status.SUBMITTED, reviewed_by=None,
        ))
        return Response({"status": Payment.Status.SUBMITTED})

    @action(detail=True, methods=["post"], url_path=r"registrations/(?P<reg_id>[0-9a-f-]{36})/payment")
    def payment(self, request, pk=None, reg_id=None):
        """Leader: {action: confirm|reject|cash}. Cash records a confirmed payment of the event price."""
        event = self.managed_event()
        reg = get_object_or_404(event.registrations.select_related("user"), pk=reg_id)
        act = request.data.get("action")
        pay = getattr(reg, "payment", None)
        if act == "cash":
            if not event.price:
                return Response({"detail": "This event is free."}, status=400)
            Payment.objects.update_or_create(registration=reg, defaults=dict(
                amount=event.price, method=Payment.Method.CASH, reference="", status=Payment.Status.CONFIRMED, reviewed_by=request.user))
        elif act in ("confirm", "reject") and pay and pay.status == Payment.Status.SUBMITTED:
            pay.status = Payment.Status.CONFIRMED if act == "confirm" else Payment.Status.REJECTED
            pay.reviewed_by = request.user
            pay.save(update_fields=["status", "reviewed_by", "updated_at"])
            if act == "reject":
                notify([reg.user], Notification.Type.REGISTRATION, f"Payment for {event.title} not confirmed",
                       "We couldn't match your MoMo transaction ID. Check it and submit again.", f"/events/{event.pk}")
        else:
            return Response({"detail": "Nothing to do for this payment."}, status=400)
        audit(request, f"payment_{act}", reg, event=str(event.pk), user=str(reg.user_id))
        return Response(RegistrationSerializer(event.registrations.select_related("user__ward", "check_in", "payment").get(pk=reg.pk)).data)

    @action(detail=True, methods=["post"])
    def unregister(self, request, pk=None):
        event = self.get_object()
        try:
            rules.cancel_registration(event.pk, request.user)
        except rules.RegistrationError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"status": Registration.Status.CANCELLED})

    @action(detail=False, methods=["get"])
    def audiences(self, request):
        """GET /api/events/audiences/ — what the caller may create events for, and where they can be held."""
        places = rules.managed_audiences(request.user)
        audiences = [
            {"audience": audience, "id": str(o.id), "name": o.name}
            for audience, qs in places.items() for o in qs.order_by("name")
        ]
        venues = GatheringPlace.objects.filter(is_active=True)
        if not places["national"].exists():
            venues = venues.filter(
                Q(id__in=places["gathering_place"].values("id"))
                | Q(stakes__in=places["stake"].values("id"))
                | Q(stakes__wards__in=places["ward"].values("id"))
                | Q(stakes__region__in=places["region"].values("id"))
            )
        return Response({"audiences": audiences,
                         "gathering_places": [{"id": str(g.id), "name": g.name} for g in venues.distinct().order_by("name")]})

    @action(detail=True, methods=["get"])
    def registrations(self, request, pk=None):
        event = self.managed_event()
        qs = event.registrations.select_related("user__ward", "check_in", "payment").order_by("created_at")
        if request.query_params.get("status") in Registration.Status.values:
            qs = qs.filter(status=request.query_params["status"])
        return Response(RegistrationSerializer(qs, many=True).data)

    @action(detail=True, methods=["post"], url_path=r"registrations/(?P<reg_id>[0-9a-f-]{36})/decision")
    def decision(self, request, pk=None, reg_id=None):
        event = self.managed_event()
        s = DecisionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        try:
            reg = rules.decide(event.pk, reg_id, request.user, s.validated_data["approve"])
        except rules.RegistrationError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        audit(request, f"registration_{reg.status}", reg, event=str(event.pk), user=str(reg.user_id))
        return Response({"id": str(reg.pk), "status": reg.status})

    def _check_in(self, request, method, **target):
        event = self.managed_event()
        try:
            ci, created = rules.check_in(event.pk, request.user, timezone.now(), method, **target)
        except rules.CheckInError as e:
            body = {"result": e.code, "detail": e.detail}
            if e.member is not None:
                body["member"] = CheckInMemberSerializer(e.member, context={"request": request}).data
            if e.registration_status:
                body["registration_status"] = e.registration_status
            return Response(body, status=CHECK_IN_ERROR_STATUS.get(e.code, status.HTTP_409_CONFLICT))
        if created:
            audit(request, f"check_in_{method}", ci, event=str(event.pk), user=str(ci.user_id))
        return Response(
            {
                "result": "checked_in" if created else "already_checked_in",
                "detail": "Checked in." if created else "Already checked in.",
                "checked_in_at": ci.checked_in_at,
                "method": ci.method,
                "member": CheckInMemberSerializer(ci.user, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="check-in")
    def check_in(self, request, pk=None):
        s = ScanSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        token = token_from_payload(s.validated_data["payload"])
        return self._check_in(request, CheckIn.Method.QR, token=token)

    @action(detail=True, methods=["post"], url_path="walk-in")
    def walk_in(self, request, pk=None):
        event = self.managed_event()
        s = ScanSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        token = token_from_payload(s.validated_data["payload"])
        try:
            ci, created, registered = rules.walk_in_check_in(event.pk, request.user, timezone.now(), token)
        except rules.CheckInError as e:
            body = {"result": e.code, "detail": e.detail}
            if e.member is not None:
                body["member"] = CheckInMemberSerializer(e.member, context={"request": request}).data
            if e.registration_status:
                body["registration_status"] = e.registration_status
            return Response(body, status=CHECK_IN_ERROR_STATUS.get(e.code, status.HTTP_409_CONFLICT))
        if registered:
            audit(request, "walk_in_registered", ci.registration, event=str(event.pk), user=str(ci.user_id))
        if created:
            audit(request, "check_in_qr", ci, event=str(event.pk), user=str(ci.user_id))
        return Response(
            {
                "result": "checked_in" if created else "already_checked_in",
                "detail": "Registered and checked in as a walk-in." if registered else ("Checked in." if created else "Already checked in."),
                "checked_in_at": ci.checked_in_at,
                "method": ci.method,
                "member": CheckInMemberSerializer(ci.user, context={"request": request}).data,
                "walk_in": registered,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="check-in/manual")
    def check_in_manual(self, request, pk=None):
        s = ManualCheckInSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        return self._check_in(request, CheckIn.Method.MANUAL, registration_id=s.validated_data["registration_id"])

    @action(detail=True, methods=["get"], url_path="check-in/search")
    def check_in_search(self, request, pk=None):
        event = self.managed_event()
        q = request.query_params.get("q", "").strip()
        if len(q) < 2:
            raise ValidationError({"q": "Type at least 2 letters of the name."})
        regs = (
            event.registrations.select_related("user__ward", "check_in")
            .filter(Q(user__display_name__icontains=q) | Q(user__first_name__icontains=q) | Q(user__last_name__icontains=q))
            .order_by("user__display_name")[:20]
        )
        return Response(CheckInSearchSerializer(regs, many=True, context={"request": request}).data)

    @action(detail=True, methods=["get"])
    def report(self, request, pk=None):
        return Response(reports.event_report(self.managed_event()))

    @action(detail=True, methods=["get"])
    def export(self, request, pk=None):
        event = self.managed_event()
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        filename = f"attendance-{slugify(event.title)[:40] or 'event'}-{timezone.localtime(event.starts_at):%Y-%m-%d}.csv"
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        response.write("﻿")  # BOM so Excel opens UTF-8 names correctly
        rows = reports.write_attendance_csv(event, response)
        audit(request, "attendance_exported", event, rows=rows)  # personal data left the system
        return response

    @action(detail=True, methods=["get"], url_path="export-xlsx")
    def export_xlsx(self, request, pk=None):
        event = self.managed_event()
        output = BytesIO()
        try:
            rows = reports.write_attendance_xlsx(event, output)
        except ModuleNotFoundError as error:
            if error.name != "openpyxl":
                raise
            return Response(
                {"detail": "Branded Excel export is not installed on this server yet. The CSV download is still available."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        response = HttpResponse(
            output.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        filename = f"attendance-{slugify(event.title)[:40] or 'event'}-{timezone.localtime(event.starts_at):%Y-%m-%d}.xlsx"
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        audit(request, "attendance_exported", event, rows=rows, format="xlsx")
        return response


class EventReportList(APIView):
    """GET /api/reports/events/?from=&to=  events I manage with registration and attendance counts.
    Default range: 90 days back to 30 days ahead."""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def get(self, request):
        now = timezone.now()
        start = day_param(request, "from") or now - timedelta(days=90)
        end = day_param(request, "to", end_of_day=True) or now + timedelta(days=30)
        if end < start:
            raise ValidationError({"to": "Must be after from."})
        events = (
            Event.objects.filter(rules.manage_q(request.user), starts_at__gte=start, starts_at__lte=end)
            .annotate(
                confirmed=Count("registrations", filter=Q(registrations__status=Registration.Status.CONFIRMED), distinct=True),
                checked_in=Count("check_ins", distinct=True),
            )
            .order_by("-starts_at")[:200]
        )
        return Response([
            {"id": str(e.id), "title": e.title, "starts_at": e.starts_at, "status": e.status,
             "audience_scope": e.audience_scope, "confirmed": e.confirmed, "checked_in": e.checked_in,
             "attendance_rate": round(e.checked_in / e.confirmed, 3) if e.confirmed else None}
            for e in events
        ])
