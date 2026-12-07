from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOnboarded
from community import rules as community
from community.models import Comment, ContentStatus, Post

from notifications import triggers

from .models import Report, audit

TARGETS = {Report.Target.POST: Post, Report.Target.COMMENT: Comment}


def visible_target(user, target_type, target_id):
    """The post/comment if the user can see it, else None."""
    posts = community.visible_posts(user)
    if target_type == Report.Target.POST:
        return posts.filter(pk=target_id).first()
    return Comment.objects.filter(pk=target_id, status=ContentStatus.VISIBLE, post__in=posts.values("id")).first()


def moderated_targets(user, target_type):
    if target_type == Report.Target.POST:
        return Post.objects.filter(community.moderated_q(user))
    return community.moderated_comments(user)


def target_summary(obj):
    return {"id": str(obj.pk), "text": obj.text[:500], "status": obj.status,
            "author": {"id": str(obj.author_id), "display_name": obj.author.display_name}}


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
        reports = Report.objects.filter(
            Q(target_type=Report.Target.POST, target_id__in=posts.values("id"))
            | Q(target_type=Report.Target.COMMENT, target_id__in=comments.values("id")),
            status=Report.Status.OPEN,
        ).order_by("created_at")
        targets = {
            Report.Target.POST: posts.select_related("author").in_bulk([r.target_id for r in reports if r.target_type == "post"]),
            Report.Target.COMMENT: comments.select_related("author").in_bulk([r.target_id for r in reports if r.target_type == "comment"]),
        }
        pending = posts.filter(status=ContentStatus.PENDING_REVIEW).select_related("author").order_by("created_at")
        return Response({
            "reports": [
                {**ReportSerializer(r).data, "target": target_summary(targets[r.target_type][r.target_id])}
                for r in reports
            ],
            "pending_posts": [target_summary(p) for p in pending],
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
