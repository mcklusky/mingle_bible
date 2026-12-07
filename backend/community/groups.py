import uuid

from django.db import IntegrityError, transaction
from django.db.models import BooleanField, Case, Count, OuterRef, Q, Subquery, Value, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.permissions import EVENT_MANAGER_ROLES, IsOnboarded, scoped_places
from common.images import replace_image
from moderation.models import audit

from . import rules
from .models import Group, GroupJoinRequest, GroupMembership
from .serializers import (
    GroupCoverSerializer, GroupJoinRequestSerializer, GroupJoinReviewSerializer,
    GroupMemberSerializer, GroupRoleSerializer, GroupSerializer,
)
from .views import require_interaction

Role = GroupMembership.Role


class GroupViewSet(mixins.CreateModelMixin, mixins.UpdateModelMixin, viewsets.ReadOnlyModelViewSet):
    """
    GET  /api/groups/?gathering_place=&mine=1   active groups (default: my gathering place)
    POST /api/groups/                           leaders of the gathering place
    GET/PATCH /api/groups/<id>/                 PATCH: leaders and group admins (is_active=false archives)
    POST /api/groups/<id>/join/ · /leave/
    GET  /api/groups/<id>/members/              members and managers
    POST/DELETE /api/groups/<id>/members/<user_id>/ {role}   managers: set role / remove
    PUT  /api/groups/<id>/cover/                managers, multipart cover_image
    Group feed: /api/posts/?feed_type=group&feed_id=<id>
    """

    serializer_class = GroupSerializer
    permission_classes = [IsAuthenticated, IsOnboarded]
    http_method_names = ["get", "post", "patch", "put", "delete"]

    def get_queryset(self):
        user = self.request.user
        managed = rules.managed_groups(user).values("id")
        return (
            Group.objects.filter(Q(is_active=True) | Q(id__in=managed))
            .select_related("gathering_place")
            .annotate(
                member_count=Count("memberships", distinct=True),
                my_role=Subquery(GroupMembership.objects.filter(group=OuterRef("pk"), user=user).values("role")[:1]),
                my_join_request_status=Subquery(
                    GroupJoinRequest.objects.filter(group=OuterRef("pk"), user=user)
                    .order_by("-created_at", "-pk").values("status")[:1]
                ),
                can_manage=Case(When(id__in=managed, then=Value(True)), default=Value(False), output_field=BooleanField()),
            )
        )

    def list(self, request, *args, **kwargs):
        qs = self.get_queryset().filter(is_active=True)
        if request.query_params.get("mine") == "1":
            qs = qs.filter(memberships__user=request.user)
        else:
            raw = request.query_params.get("gathering_place") or request.user.home_gathering_place_id
            try:
                qs = qs.filter(gathering_place_id=uuid.UUID(str(raw)))
            except ValueError:
                raise ValidationError({"gathering_place": "Not a valid id."})
        return Response(self.get_serializer(qs, many=True).data)

    def managed_group(self):
        return get_object_or_404(rules.managed_groups(self.request.user), pk=self.kwargs["pk"])

    def fresh(self, group):
        return self.get_serializer(self.get_queryset().get(pk=group.pk)).data

    def create(self, request, *args, **kwargs):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        places = scoped_places(request.user, EVENT_MANAGER_ROLES)["gathering_place"]
        if not places.filter(id=s.validated_data["gathering_place"].id).exists():
            raise PermissionDenied("Only leaders of this gathering place can create groups.")
        with transaction.atomic():
            group = s.save(created_by=request.user)
            GroupMembership.objects.create(group=group, user=request.user, role=Role.ADMIN)
            audit(request, "group_created", group, name=group.name)
        return Response(self.fresh(group), status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        group = self.managed_group()
        s = self.get_serializer(group, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        if "gathering_place" in s.validated_data and s.validated_data["gathering_place"] != group.gathering_place:
            raise ValidationError({"gathering_place": "A group can't move to another gathering place."})
        s.save()
        return Response(self.fresh(group))

    @action(detail=True, methods=["post"])
    def join(self, request, pk=None):
        group = get_object_or_404(Group, pk=pk, is_active=True)
        require_interaction(request.user)
        if group.is_private and not GroupMembership.objects.filter(group=group, user=request.user).exists():
            with transaction.atomic():
                Group.objects.select_for_update().get(pk=group.pk)
                join_request, created = GroupJoinRequest.objects.get_or_create(
                    group=group, user=request.user, status=GroupJoinRequest.Status.PENDING
                )
            if created:
                audit(request, "group_join_requested", group, user=str(request.user.pk))
                from notifications.triggers import group_join_request_created

                group_join_request_created(join_request)
            return Response(self.fresh(group), status=status.HTTP_202_ACCEPTED)
        try:
            with transaction.atomic():
                GroupMembership.objects.get_or_create(group=group, user=request.user)
        except IntegrityError:
            pass  # joined twice at once: already a member
        return Response(self.fresh(group))

    @action(detail=True, methods=["post"], url_path="cancel-join-request")
    def cancel_join_request(self, request, pk=None):
        join_request = get_object_or_404(
            GroupJoinRequest.objects.filter(group_id=pk, user=request.user, status=GroupJoinRequest.Status.PENDING)
        )
        join_request.status = GroupJoinRequest.Status.CANCELLED
        join_request.save(update_fields=["status", "updated_at"])
        audit(request, "group_join_request_cancelled", join_request.group, user=str(request.user.pk))
        return Response(self.fresh(join_request.group))

    @action(detail=True, methods=["get", "post"], url_path="join-requests")
    def join_requests(self, request, pk=None):
        group = self.managed_group()
        if request.method == "GET":
            qs = GroupJoinRequest.objects.filter(group=group, status=GroupJoinRequest.Status.PENDING).select_related("user")
            return Response(GroupJoinReviewSerializer(qs, many=True, context={"request": request}).data)

        s = GroupJoinRequestSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            Group.objects.select_for_update().get(pk=group.pk)
            join_request = get_object_or_404(
                GroupJoinRequest.objects.select_for_update().filter(
                    group=group, pk=s.validated_data["id"], status=GroupJoinRequest.Status.PENDING
                )
            )
            approved = s.validated_data["approve"]
            if approved:
                GroupMembership.objects.get_or_create(group=group, user=join_request.user)
            join_request.status = GroupJoinRequest.Status.APPROVED if approved else GroupJoinRequest.Status.REJECTED
            join_request.reviewed_by = request.user
            join_request.decided_at = timezone.now()
            join_request.save(update_fields=["status", "reviewed_by", "decided_at", "updated_at"])
            audit(request, "group_join_request_approved" if approved else "group_join_request_rejected", group, user=str(join_request.user_id))
            from notifications.triggers import group_join_request_decided

            group_join_request_decided(join_request)
        return Response(GroupJoinReviewSerializer(join_request, context={"request": request}).data)

    @action(detail=True, methods=["post"])
    def leave(self, request, pk=None):
        with transaction.atomic():
            group = get_object_or_404(Group.objects.select_for_update(), pk=pk)
            membership = GroupMembership.objects.filter(group=group, user=request.user).first()
            if (
                group.is_active
                and membership
                and membership.role == Role.ADMIN
                and group.memberships.filter(role=Role.ADMIN).count() == 1
            ):
                raise ValidationError({"detail": "Add another group admin before leaving."})
            if membership:
                membership.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)  # group may be archived, so don't re-read it

    @action(detail=True, methods=["get"])
    def members(self, request, pk=None):
        group = self.get_object()
        if not (group.memberships.filter(user=request.user).exists() or group.can_manage):
            raise PermissionDenied("Join the group to see its members.")
        qs = group.memberships.select_related("user").order_by("-role", "user__display_name")
        return Response(GroupMemberSerializer(qs, many=True, context={"request": request}).data)

    @action(detail=True, methods=["post", "delete"], url_path=r"members/(?P<user_id>[0-9a-f-]{36})")
    def member(self, request, pk=None, user_id=None):
        with transaction.atomic():
            get_object_or_404(rules.managed_groups(request.user), pk=pk)
            group = get_object_or_404(Group.objects.select_for_update(), pk=pk)
            membership = get_object_or_404(GroupMembership, group=group, user_id=user_id)
            last_admin = (
                group.is_active
                and membership.role == Role.ADMIN
                and group.memberships.filter(role=Role.ADMIN).count() == 1
            )
            if request.method == "DELETE":
                if last_admin:
                    raise ValidationError({"detail": "Add another group admin before removing this one."})
                membership.delete()
                audit(request, "group_member_removed", group, user=user_id)
                return Response(status=status.HTTP_204_NO_CONTENT)
            s = GroupRoleSerializer(data=request.data)
            s.is_valid(raise_exception=True)
            if last_admin and s.validated_data["role"] != Role.ADMIN:
                raise ValidationError({"detail": "An active group must have at least one admin."})
            membership.role = s.validated_data["role"]
            membership.save(update_fields=["role", "updated_at"])
            audit(request, "group_role_changed", group, user=user_id, role=membership.role)
            return Response(GroupMemberSerializer(membership, context={"request": request}).data)

    @action(detail=True, methods=["put"], parser_classes=[MultiPartParser])
    def cover(self, request, pk=None):
        group = self.managed_group()
        s = GroupCoverSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        replace_image(group, "cover_image", s.validated_data["cover_image"])
        return Response(self.fresh(group))
