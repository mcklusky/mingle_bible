from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import MODERATOR_ROLES, SUSPENDER_ROLES, IsOnboarded, users_in_scope
from community import rules as community
from community.models import Comment, ContentStatus, Post, Reel, ReelComment, StatusComment, StatusUpdate
from community.reels import moderated_reel_comments, moderated_reels, visible_reel_comments, visible_reels
from community.statuses import moderated_status_comments, moderated_statuses, visible_status_comments, visible_statuses
from events.models import EventPhoto, PhotoComment
from events.photos import moderated_photo_comments, moderated_photos, visible_photo_comments, visible_photos

from notifications import triggers

from .models import Feedback, Report, audit

TARGETS = {Report.Target.POST: Post, Report.Target.COMMENT: Comment, Report.Target.PHOTO: EventPhoto, Report.Target.STATUS: StatusUpdate, Report.Target.REEL: Reel, Report.Target.REEL_COMMENT: ReelComment, Report.Target.STATUS_COMMENT: StatusComment, Report.Target.PHOTO_COMMENT: PhotoComment}


def visible_target(user, target_type, target_id):
    """The post/comment/photo if the user can see it, else None."""
    if target_type == Report.Target.PHOTO:
        return visible_photos(user).filter(pk=target_id).first()
    if target_type == Report.Target.STATUS:
        return visible_statuses(user).filter(pk=target_id).first()
    if target_type == Report.Target.REEL:
        return visible_reels(user).filter(pk=target_id).first()
    if target_type == Report.Target.REEL_COMMENT:
        return visible_reel_comments(user).filter(pk=target_id).first()
    if target_type == Report.Target.STATUS_COMMENT:
        return visible_status_comments(user).filter(pk=target_id).first()
    if target_type == Report.Target.PHOTO_COMMENT:
        return visible_photo_comments(user).filter(pk=target_id).first()
    posts = community.visible_posts(user)
    if target_type == Report.Target.POST:
        return posts.filter(pk=target_id).first()
    return Comment.objects.filter(pk=target_id, status=ContentStatus.VISIBLE, post__in=posts.values("id")).first()


def moderated_targets(user, target_type):
    if target_type == Report.Target.PHOTO:
        return moderated_photos(user)
    if target_type == Report.Target.STATUS:
        return moderated_statuses(user)
    if target_type == Report.Target.REEL:
        return moderated_reels(user)
    if target_type == Report.Target.REEL_COMMENT:
        return moderated_reel_comments(user)
    if target_type == Report.Target.STATUS_COMMENT:
        return moderated_status_comments(user)
    if target_type == Report.Target.PHOTO_COMMENT:
        return moderated_photo_comments(user)
    if target_type == Report.Target.POST:
        return Post.objects.filter(community.moderated_q(user))
    return community.moderated_comments(user)


def target_summary(obj):
    return {"id": str(obj.pk), "text": obj.text[:500], "status": obj.status,
            "author": {"id": str(obj.author_id), "display_name": obj.author.display_name},
            "image": _image(obj)}


def _image(obj):
    if isinstance(obj, Reel):
        return obj.poster.url if obj.poster else None
    return obj.file.url if isinstance(obj, (EventPhoto, StatusUpdate)) and obj.file else None


# ---------- Anyone: report ----------

class ReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = Report
        fields = ["id", "target_type", "target_id", "reason", "text", "status", "created_at"]
        read_only_fields = ["status"]
        extra_kwargs = {"text": {"max_length": 500}}


class ReportCreate(APIView):
    """POST /api/reports/ {target_type: post|comment, target_id, reason, text}"""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def post(self, request):
        s = ReportSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        if visible_target(request.user, d["target_type"], d["target_id"]) is None:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        try:
            with transaction.atomic():
                report = s.save(reporter=request.user)
        except IntegrityError:  # already reported and still open: same answer, no duplicate
            report = Report.objects.get(reporter=request.user, target_type=d["target_type"],
                                        target_id=d["target_id"], status=Report.Status.OPEN)
        return Response(ReportSerializer(report).data, status=status.HTTP_201_CREATED)


# ---------- Moderators ----------

class Queue(APIView):
    """GET /api/moderation/queue/ — open reports and posts waiting for review, in my scope."""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def get(self, request):
        user = request.user
        posts = moderated_targets(user, Report.Target.POST)
        comments = moderated_targets(user, Report.Target.COMMENT)
        photos = moderated_targets(user, Report.Target.PHOTO)
        statuses = moderated_targets(user, Report.Target.STATUS).filter(expires_at__gt=timezone.now())
        reels = moderated_targets(user, Report.Target.REEL)
        reel_comments = moderated_targets(user, Report.Target.REEL_COMMENT)
        status_comments = moderated_targets(user, Report.Target.STATUS_COMMENT)
        photo_comments = moderated_targets(user, Report.Target.PHOTO_COMMENT)
        reports = Report.objects.filter(
            Q(target_type=Report.Target.POST, target_id__in=posts.values("id"))
            | Q(target_type=Report.Target.COMMENT, target_id__in=comments.values("id"))
            | Q(target_type=Report.Target.PHOTO, target_id__in=photos.values("id"))
            | Q(target_type=Report.Target.STATUS, target_id__in=statuses.values("id"))
            | Q(target_type=Report.Target.REEL, target_id__in=reels.values("id"))
            | Q(target_type=Report.Target.REEL_COMMENT, target_id__in=reel_comments.values("id"))
            | Q(target_type=Report.Target.STATUS_COMMENT, target_id__in=status_comments.values("id"))
            | Q(target_type=Report.Target.PHOTO_COMMENT, target_id__in=photo_comments.values("id")),
            status=Report.Status.OPEN,
        ).order_by("created_at")
        targets = {
            Report.Target.POST: posts.select_related("author").in_bulk([r.target_id for r in reports if r.target_type == "post"]),
            Report.Target.COMMENT: comments.select_related("author").in_bulk([r.target_id for r in reports if r.target_type == "comment"]),
            Report.Target.PHOTO: photos.select_related("author").in_bulk([r.target_id for r in reports if r.target_type == "photo"]),
            Report.Target.STATUS: statuses.select_related("author").in_bulk([r.target_id for r in reports if r.target_type == "status"]),
            Report.Target.REEL: reels.select_related("author").in_bulk([r.target_id for r in reports if r.target_type == "reel"]),
            Report.Target.REEL_COMMENT: reel_comments.select_related("author").in_bulk([r.target_id for r in reports if r.target_type == "reel_cmt"]),
            Report.Target.STATUS_COMMENT: status_comments.select_related("author").in_bulk([r.target_id for r in reports if r.target_type == "status_cmt"]),
            Report.Target.PHOTO_COMMENT: photo_comments.select_related("author").in_bulk([r.target_id for r in reports if r.target_type == "photo_cmt"]),
        }
        pending = posts.filter(status=ContentStatus.PENDING_REVIEW).select_related("author").order_by("created_at")
        return Response({
            "reports": [
                {**ReportSerializer(r).data, "target": target_summary(targets[r.target_type][r.target_id])}
                for r in reports
            ],
            "pending_posts": [target_summary(p) for p in pending],
            "pending_reels": [target_summary(r) for r in reels.filter(status=ContentStatus.PENDING_REVIEW, state=Reel.State.READY).select_related("author")],
            "pending_statuses": [target_summary(st) for st in statuses.filter(status=ContentStatus.PENDING_REVIEW).select_related("author")],
        })


class ActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["hide", "restore", "approve"])
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


# action -> (statuses it applies to, new status)
TRANSITIONS = {
    "hide": ((ContentStatus.VISIBLE, ContentStatus.PENDING_REVIEW), ContentStatus.HIDDEN),
    "restore": ((ContentStatus.HIDDEN,), ContentStatus.VISIBLE),
    "approve": ((ContentStatus.PENDING_REVIEW,), ContentStatus.VISIBLE),
}


class ContentAction(APIView):
    """POST /api/moderation/<post|comment>/<id>/ {action: hide|restore|approve, reason}"""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def post(self, request, target_type, target_id):
        if target_type not in TARGETS:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        s = ActionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        action, reason = s.validated_data["action"], s.validated_data["reason"].strip()
        if action == "hide" and not reason:
            return Response({"reason": ["Say why, so the author and reporter can be told."]}, status=400)
        with transaction.atomic():
            obj = get_object_or_404(moderated_targets(request.user, target_type).select_for_update(), pk=target_id)
            allowed_from, new_status = TRANSITIONS[action]
            if obj.status not in allowed_from:
                return Response({"detail": f"Can't {action} content that is {obj.status}."}, status=status.HTTP_409_CONFLICT)
            obj.status = new_status
            obj.save(update_fields=["status", "updated_at"])
            closed = 0
            if action == "hide":
                open_reports = Report.objects.filter(target_type=target_type, target_id=obj.pk, status=Report.Status.OPEN)
                triggers.content_hidden(obj, reason, list(open_reports.values_list("reporter_id", flat=True)))
                closed = open_reports.update(
                    status=Report.Status.ACTIONED, handled_by=request.user, handled_at=timezone.now(), outcome=reason
                )
            audit(request, f"{target_type}_{action}", obj, reason=reason, reports_closed=closed)
        return Response({"id": str(obj.pk), "status": obj.status, "reports_closed": closed})


class DismissReport(APIView):
    """POST /api/moderation/reports/<id>/dismiss/ {outcome}"""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def post(self, request, report_id):
        outcome = str(request.data.get("outcome", ""))[:500]
        with transaction.atomic():
            report = get_object_or_404(Report.objects.select_for_update(), pk=report_id, status=Report.Status.OPEN)
            if not moderated_targets(request.user, report.target_type).filter(pk=report.target_id).exists():
                return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
            report.status, report.handled_by, report.handled_at, report.outcome = (
                Report.Status.DISMISSED, request.user, timezone.now(), outcome)
            report.save()
            audit(request, "report_dismissed", report, outcome=outcome)
            triggers.report_dismissed(report)
        return Response(ReportSerializer(report).data)


class UserActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["warn", "suspend", "reinstate"])
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    days = serializers.IntegerField(min_value=1, max_value=365, required=False, allow_null=True)


S = User.Status


class UserAction(APIView):
    """POST /api/moderation/users/<id>/ {action: warn|suspend|reinstate, reason}

    warn: active/limited -> limited (posts need review again). suspend: -> suspended.
    reinstate: back to active (members) or limited (friends).
    suspend takes optional days; notify_tick lifts it when they are up (moderation.suspensions).
    """

    permission_classes = [IsAuthenticated, IsOnboarded]

    def post(self, request, user_id):
        s = UserActionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        action, reason = s.validated_data["action"], s.validated_data["reason"].strip()
        if action != "reinstate" and not reason:
            return Response({"reason": ["Say why. The person will see this."]}, status=400)
        with transaction.atomic():
            get_object_or_404(users_in_scope(request.user, MODERATOR_ROLES), pk=user_id)
            member = User.objects.select_for_update().get(pk=user_id)  # Postgres can't lock a DISTINCT query
            needs_suspend_power = action == "suspend" or member.status == S.SUSPENDED
            if needs_suspend_power and not users_in_scope(request.user, SUSPENDER_ROLES).filter(pk=member.pk).exists():
                return Response({"detail": "Only stake leaders and moderators can suspend or lift a suspension."},
                                status=status.HTTP_403_FORBIDDEN)
            normal = S.ACTIVE if member.membership_type == User.Membership.MEMBER else S.LIMITED
            new_status = {"warn": S.LIMITED, "suspend": S.SUSPENDED, "reinstate": normal}[action]
            allowed_from = {"warn": (S.ACTIVE, S.LIMITED), "suspend": (S.ACTIVE, S.LIMITED), "reinstate": (S.LIMITED, S.SUSPENDED)}[action]
            if member.status not in allowed_from or (action == "reinstate" and member.status == normal):
                return Response({"detail": f"Can't {action} an account that is {member.status}."}, status=status.HTTP_409_CONFLICT)
            old = member.status
            days = s.validated_data.get("days") if action == "suspend" else None
            member.status = new_status
            member.suspended_until = timezone.now() + timedelta(days=days) if days else None
            member.save(update_fields=["status", "suspended_until", "updated_at"])
            audit(request, f"user_{action}", member, reason=reason, old_status=old, days=days)
            triggers.account_action(member, action, reason)
        return Response({"id": str(member.pk), "status": member.status, "suspended_until": member.suspended_until})


# ---------- Pilot feedback ----------

class FeedbackSerializer(serializers.ModelSerializer):
    class Meta:
        model = Feedback
        fields = ["id", "message", "page", "created_at"]
        extra_kwargs = {"message": {"max_length": 2000}}

    def validate_message(self, value):
        if not value.strip():
            raise serializers.ValidationError("Please write something.")
        return value.strip()


class FeedbackCreate(APIView):
    """POST /api/feedback/ {message, page?}. Open to any signed-in user, pending ones included."""

    permission_classes = [IsAuthenticated]
    throttle_scope = "feedback"

    def post(self, request):
        s = FeedbackSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(user=request.user, user_agent=request.META.get("HTTP_USER_AGENT", "")[:300])
        return Response(s.data, status=status.HTTP_201_CREATED)
