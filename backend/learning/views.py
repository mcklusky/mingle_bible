from datetime import datetime, time, timedelta

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import URLValidator
from django.db.models import BooleanField, Case, Count, Exists, Max, OuterRef, Prefetch, Q, Subquery, Value, When
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_date
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts import qr
from accounts.models import User
from accounts.permissions import EVENT_MANAGER_ROLES, IsOnboarded, scoped_places
from moderation.models import audit

from . import files, rules
from .models import Assignment, Attempt, Certificate, ClassSession, Course, Enrollment, Lesson, LessonProgress, Quiz, SessionAttendance, Submission
from .serializers import (
    AssignmentSerializer,
    CertificateSerializer,
    CourseSerializer,
    EnrollmentSerializer,
    LearnerQuizSerializer,
    LessonSerializer,
    PersonSerializer,
    QuizSerializer,
    SessionSerializer,
    SubmissionSerializer,
)

PERMS = [IsAuthenticated, IsOnboarded]


def fail(e):
    return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)


class CourseViewSet(mixins.CreateModelMixin, mixins.UpdateModelMixin, viewsets.ReadOnlyModelViewSet):
    """
    GET  /api/courses/?gathering_place=&category=&mine=1     classes (default: my gathering place)
    POST /api/courses/                                       leaders of the gathering place
    PATCH /api/courses/<id>/                                 managers (place leaders, the teacher)
    POST /api/courses/<id>/enroll/ · /drop/
    GET  /api/courses/<id>/enrollments/                      managers
    POST /api/courses/<id>/enrollments/<enrollment_id>/      managers {action: approve|reject|complete}
    GET/POST /api/courses/<id>/lessons/ · sessions/ · quizzes/ · assignments/
    GET  /api/courses/<id>/progress/                         my progress
    GET  /api/courses/places/                                where I can add classes
    GET  /api/courses/teachers/?gathering_place=&q=          people a leader can pick as teacher
    """

    serializer_class = CourseSerializer
    permission_classes = PERMS
    http_method_names = ["get", "post", "patch"]

    def get_queryset(self):
        user = self.request.user
        managed = rules.managed_courses(user).values("pk")
        mine = Enrollment.objects.filter(course=OuterRef("pk"), user=user).values("status")[:1]
        return (
            rules.visible_courses(user)
            .select_related("gathering_place", "teacher")
            .annotate(
                enrolled_count=Count("enrollments", filter=Q(enrollments__status=Enrollment.Status.ENROLLED), distinct=True),
                my_enrollment=Subquery(mine),
                can_manage=Case(When(pk__in=managed, then=Value(True)), default=Value(False), output_field=BooleanField()),
            )
        )

    def list(self, request, *args, **kwargs):
        qs, p = self.get_queryset(), request.query_params
        if p.get("mine") == "1":
            qs = qs.filter(pk__in=rules.my_courses(request.user).values("pk"))
        else:
            place = p.get("gathering_place") or request.user.home_gathering_place_id
            qs = qs.filter(gathering_place_id=place) if place else qs.none()
            qs = qs.exclude(ends_on__lt=timezone.localdate())
        if p.get("category") in Course.Category.values:
            qs = qs.filter(category=p["category"])
        return Response(self.get_serializer(qs, many=True).data)

    def course(self):
        return get_object_or_404(self.get_queryset(), pk=self.kwargs["pk"])

    def managed(self):
        return get_object_or_404(self.get_queryset().filter(can_manage=True), pk=self.kwargs["pk"])

    def perform_create(self, s):
        place = s.validated_data["gathering_place"]
        if not scoped_places(self.request.user, EVENT_MANAGER_ROLES)["gathering_place"].filter(pk=place.pk).exists():
            raise PermissionDenied("Only leaders of this gathering place can add classes.")
        course = s.save(created_by=self.request.user)
        audit(self.request, "course_created", course, title=course.title)

    def create(self, request, *args, **kwargs):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        self.perform_create(s)
        return Response(self.get_serializer(self.get_queryset().get(pk=s.instance.pk)).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        course = self.managed()
        s = self.get_serializer(course, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(self.get_serializer(self.get_queryset().get(pk=course.pk)).data)

    @action(detail=False, methods=["get"])
    def places(self, request):
        """Gathering places where the caller may add classes."""
        qs = scoped_places(request.user, EVENT_MANAGER_ROLES)["gathering_place"].filter(is_active=True).order_by("name")
        return Response([{"id": str(g.id), "name": g.name} for g in qs])

    @action(detail=False, methods=["get"])
    def teachers(self, request):
        places = scoped_places(request.user, EVENT_MANAGER_ROLES)["gathering_place"]
        place = request.query_params.get("gathering_place")
        if not place or not places.filter(pk=place).exists():
            raise PermissionDenied("Only leaders can pick teachers.")
        q = request.query_params.get("q", "").strip()
        users = User.objects.filter(status=User.Status.ACTIVE).filter(
            Q(home_gathering_place_id=place) | Q(ward__stake__gathering_places=place)
        )
        if q:
            users = users.filter(Q(display_name__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q))
        return Response(PersonSerializer(users.distinct().order_by("display_name")[:20], many=True, context={"request": request}).data)

    @action(detail=True, methods=["post"])
    def enroll(self, request, pk=None):
        self.course()
        try:
            e = rules.enroll(pk, request.user)
        except rules.LearningError as err:
            return fail(err)
        return Response({"status": e.status})

    @action(detail=True, methods=["post"])
    def drop(self, request, pk=None):
        try:
            rules.drop(pk, request.user)
        except rules.LearningError as err:
            return fail(err)
        return Response({"status": Enrollment.Status.DROPPED})

    @action(detail=True, methods=["get"])
    def enrollments(self, request, pk=None):
        course = self.managed()
        qs = course.enrollments.select_related("user", "certificate").exclude(status=Enrollment.Status.DROPPED).order_by("status", "user__display_name")
        return Response(EnrollmentSerializer(qs, many=True, context={"request": request}).data)

    @action(detail=True, methods=["post"], url_path=r"enrollments/(?P<enrollment_id>[0-9a-f-]{36})")
    def enrollment(self, request, pk=None, enrollment_id=None):
        course = self.managed()
        e = get_object_or_404(Enrollment, course=course, pk=enrollment_id)
        act = request.data.get("action")
        try:
            if act in ("approve", "reject"):
                rules.decide(e, act == "approve")
            elif act == "complete":
                rules.complete(e, request.user)
            else:
                raise ValidationError({"action": "Use approve, reject or complete."})
        except rules.LearningError as err:
            return fail(err)
        audit(request, f"enrollment_{act}", course, user=str(e.user_id))
        e.refresh_from_db()
        return Response(EnrollmentSerializer(e, context={"request": request}).data)

    @action(detail=True, methods=["get", "post"])
    def lessons(self, request, pk=None):
        course = self.course()
        if request.method == "POST":
            if not course.can_manage:
                raise PermissionDenied("Only the teacher and leaders can add lessons.")
            s = LessonSerializer(data=request.data)
            s.is_valid(raise_exception=True)
            s.save(course=course, created_by=request.user)
            return Response(s.data, status=status.HTTP_201_CREATED)
        done = LessonProgress.objects.filter(lesson=OuterRef("pk"), user=request.user)
        qs = course.lessons.annotate(done=Exists(done))
        data = LessonSerializer(qs, many=True).data
        if not (course.can_manage or rules.is_enrolled(request.user, course)):
            for d in data:  # outline only until you join
                d["content"] = ""
        return Response(data)

    @action(detail=True, methods=["get", "post"])
    def sessions(self, request, pk=None):
        course = self.course()
        if request.method == "POST":
            if not course.can_manage:
                raise PermissionDenied("Only the teacher and leaders can plan sessions.")
            s = SessionSerializer(data=request.data, context={"course": course})
            s.is_valid(raise_exception=True)
            s.save(course=course, teacher=s.validated_data.get("teacher", course.teacher))
            return Response(SessionSerializer(s.instance).data, status=status.HTTP_201_CREATED)
        qs = course.sessions.select_related("lesson", "teacher", "course").annotate(attended=Count("attendance"))
        data = SessionSerializer(qs, many=True).data
        if not course.can_manage:
            for d in data:
                d["attended"] = None
        return Response(data)

    @action(detail=True, methods=["get", "post"])
    def quizzes(self, request, pk=None):
        course = self.course()
        if request.method == "POST":
            if not course.can_manage:
                raise PermissionDenied("Only the teacher and leaders can add quizzes.")
            s = QuizSerializer(data=request.data)
            s.is_valid(raise_exception=True)
            s.save(course=course)
            return Response(s.data, status=status.HTTP_201_CREATED)
        qs = course.quizzes.prefetch_related("questions").annotate(
            best_score=Max("attempts__score", filter=Q(attempts__user=request.user)),
            passed=Exists(Attempt.objects.filter(quiz=OuterRef("pk"), user=request.user, passed=True)),
        )
        if not course.can_manage:
            qs = qs.filter(is_published=True)
        return Response((QuizSerializer if course.can_manage else LearnerQuizSerializer)(qs, many=True).data)

    @action(detail=True, methods=["get", "post"])
    def assignments(self, request, pk=None):
        course = self.course()
        if request.method == "POST":
            if not course.can_manage:
                raise PermissionDenied("Only the teacher and leaders can add assignments.")
            s = AssignmentSerializer(data=request.data, context={"course": course})
            s.is_valid(raise_exception=True)
            a = s.save(course=course)
            if a.is_published:
                rules.announce_assignment(a)
            return Response(AssignmentSerializer(a).data, status=status.HTTP_201_CREATED)
        return Response(assignment_list(request, course.assignments.all(), course.can_manage))

    @action(detail=True, methods=["get"])
    def progress(self, request, pk=None):
        course = self.course()
        e = Enrollment.objects.filter(course=course, user=request.user).select_related("certificate").first()
        cert = getattr(e, "certificate", None) if e else None
        return Response({**rules.progress(request.user, course), "status": e.status if e else None, "certificate": cert.code if cert else None})

    @action(detail=True, methods=["get"], url_path="learner-progress")
    def learner_progress(self, request, pk=None):
        """Managers get a lightweight progress and quiz summary for each active learner."""
        course = self.managed()
        enrollments = list(
            course.enrollments.filter(status__in=Enrollment.ACTIVE)
            .select_related("user").order_by("user__display_name")
        )
        user_ids = [enrollment.user_id for enrollment in enrollments]
        lessons_total = course.lessons.count()
        done_by_user = {
            row["user_id"]: row["done"]
            for row in LessonProgress.objects.filter(lesson__course=course, user_id__in=user_ids)
            .values("user_id").annotate(done=Count("lesson_id", distinct=True))
        }
        quizzes = list(course.quizzes.filter(is_published=True).values("id", "title", "pass_mark"))
        quiz_results = {}
        attempts = Attempt.objects.filter(
            quiz__course=course, quiz__is_published=True, user_id__in=user_ids,
        ).select_related("quiz").order_by("created_at", "pk")
        for attempt in attempts:
            key = (attempt.user_id, attempt.quiz_id)
            result = quiz_results.setdefault(key, {"best_score": attempt.score, "latest_score": attempt.score, "passed": False})
            result["best_score"] = max(result["best_score"], attempt.score)
            result["latest_score"] = attempt.score
            result["passed"] = result["passed"] or attempt.passed

        assignments = list(course.assignments.filter(is_published=True).values("id", "title", "points"))
        subs = {
            (x.user_id, x.assignment_id): x
            for x in Submission.objects.filter(assignment__course=course, assignment__is_published=True, user_id__in=user_ids).select_related("assignment")
        }

        def work(user_id):
            rows = []
            for a in assignments:
                sub = subs.get((user_id, a["id"]))
                rows.append({"id": str(a["id"]), "title": a["title"], "points": a["points"], "submitted": bool(sub),
                             "late": sub.late if sub else False, "score": sub.score if sub else None})
            return rows

        return Response([
            {
                "assignments": work(enrollment.user_id),
                "user": {"id": str(enrollment.user_id), "display_name": enrollment.user.display_name, "photo": request.build_absolute_uri(enrollment.user.photo.url) if enrollment.user.photo else None},
                "status": enrollment.status,
                "lessons_done": done_by_user.get(enrollment.user_id, 0),
                "lessons_total": lessons_total,
                "quizzes": [
                    {"id": str(quiz["id"]), "title": quiz["title"], **quiz_results.get((enrollment.user_id, quiz["id"]), {"best_score": None, "latest_score": None, "passed": False})}
                    for quiz in quizzes
                ],
            }
            for enrollment in enrollments
        ])


class LessonDetail(mixins.UpdateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """GET/PATCH/DELETE /api/lessons/<id>/ (edit: managers) · POST /api/lessons/<id>/done/ (learners)"""

    serializer_class = LessonSerializer
    permission_classes = PERMS
    queryset = Lesson.objects.select_related("course")

    def managed(self):
        return get_object_or_404(Lesson.objects.filter(course__in=rules.managed_courses(self.request.user)), pk=self.kwargs["pk"])

    def retrieve(self, request, pk=None):
        lesson = get_object_or_404(Lesson.objects.filter(course__in=rules.visible_courses(request.user)), pk=pk)
        if not (rules.is_enrolled(request.user, lesson.course) or rules.managed_courses(request.user).filter(pk=lesson.course_id).exists()):
            raise PermissionDenied("Join the class to read its lessons.")
        data = LessonSerializer(lesson).data
        data["done"] = LessonProgress.objects.filter(lesson=lesson, user=request.user).exists()
        return Response(data)

    def update(self, request, *args, **kwargs):
        s = LessonSerializer(self.managed(), data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def destroy(self, request, *args, **kwargs):
        self.managed().delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def done(self, request, pk=None):
        lesson = get_object_or_404(Lesson, pk=pk)
        if not rules.is_enrolled(request.user, lesson.course):
            raise PermissionDenied("Join the class first.")
        LessonProgress.objects.get_or_create(lesson=lesson, user=request.user)
        return Response({"done": True})


class SessionDetail(mixins.UpdateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """PATCH/DELETE /api/class-sessions/<id>/ (managers; PATCH teacher = rota swap)
    GET/POST /api/class-sessions/<id>/attendance/ (managers and the session's teacher) {payload} or {user_id}"""

    serializer_class = SessionSerializer
    permission_classes = PERMS

    def get_queryset(self):
        return ClassSession.objects.filter(course__in=rules.managed_courses(self.request.user))

    @action(detail=True, methods=["get", "post"])
    def attendance(self, request, pk=None):
        session = get_object_or_404(ClassSession.objects.select_related("course"), pk=pk)
        if not rules.can_take_attendance(request.user, session):
            raise PermissionDenied("Only the teacher and leaders can take attendance.")
        if request.method == "GET":
            present = set(session.attendance.values_list("user_id", flat=True))
            learners = Enrollment.objects.filter(course=session.course, status__in=Enrollment.ACTIVE).select_related("user")
            return Response([
                {**PersonSerializer(e.user, context={"request": request}).data, "present": e.user_id in present} for e in learners
            ])
        if request.data.get("payload"):
            token = qr.token_from_payload(request.data["payload"])
            learner = User.objects.filter(qr_token=token).first() if token else None
            method = SessionAttendance.Method.QR
            if learner is None:
                return fail("This QR code is not valid.")
        else:
            learner = get_object_or_404(User, pk=request.data.get("user_id"))
            method = SessionAttendance.Method.MANUAL
        try:
            _, created = rules.mark_attendance(session, learner, request.user, method)
        except rules.LearningError as err:
            return fail(err)
        return Response({"user": PersonSerializer(learner, context={"request": request}).data, "already": not created})


class QuizDetail(mixins.UpdateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """GET /api/quizzes/<id>/ · PATCH/DELETE (managers) · POST /api/quizzes/<id>/attempt/ {answers: [index, ...]}"""

    serializer_class = QuizSerializer
    permission_classes = PERMS

    def get_queryset(self):
        return Quiz.objects.filter(course__in=rules.managed_courses(self.request.user)).prefetch_related("questions")

    def retrieve(self, request, pk=None):
        quiz = get_object_or_404(Quiz.objects.filter(course__in=rules.visible_courses(request.user)), pk=pk)
        if self.get_queryset().filter(pk=pk).exists():
            return Response(QuizSerializer(quiz).data)
        if not quiz.is_published or not rules.is_enrolled(request.user, quiz.course):
            raise PermissionDenied("Join the class to take its quizzes.")
        return Response(LearnerQuizSerializer(quiz).data)

    @action(detail=True, methods=["post"])
    def attempt(self, request, pk=None):
        quiz = get_object_or_404(Quiz.objects.filter(is_published=True), pk=pk)
        try:
            a = rules.submit_attempt(quiz, request.user, request.data.get("answers"))
        except rules.LearningError as err:
            return fail(err)
        right = [q.answer for q in quiz.questions.all()]  # shown after submitting so learners can learn from mistakes
        return Response({"score": a.score, "passed": a.passed, "pass_mark": quiz.pass_mark, "correct": right}, status=status.HTTP_201_CREATED)


def assignment_list(request, qs, manager):
    """Managers see every assignment with hand-in counts; learners see published ones with their own submission."""
    if manager:
        qs = qs.annotate(
            submitted_count=Count("submissions", distinct=True),
            ungraded_count=Count("submissions", filter=Q(submissions__graded_at__isnull=True), distinct=True),
        )
        return AssignmentSerializer(qs.select_related("course"), many=True).data
    qs = qs.filter(is_published=True).select_related("course").prefetch_related(
        Prefetch("submissions", queryset=Submission.objects.filter(user=request.user).select_related("assignment"))
    )
    return AssignmentSerializer(qs, many=True, context={"request": request, "learner": request.user}).data


class AssignmentDetail(mixins.UpdateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """
    GET    /api/assignments/<id>/                        learners (published, enrolled) with their submission; managers
    PATCH/DELETE /api/assignments/<id>/                  managers; publishing tells enrolled learners
    POST   /api/assignments/<id>/submit/                 learners {text, link, file?, remove_file?} (multipart); replaces it until graded
    GET    /api/assignments/<id>/submissions/<sub_id>/file/   the learner and managers: download the attached file
    GET    /api/assignments/<id>/submissions/            managers: every learner, handed in or not
    POST   /api/assignments/<id>/submissions/<sub_id>/   managers {score, feedback} or {rubric_scores: [...], feedback}
    """

    serializer_class = AssignmentSerializer
    permission_classes = PERMS

    def get_queryset(self):
        return Assignment.objects.filter(course__in=rules.managed_courses(self.request.user)).select_related("course")

    def retrieve(self, request, pk=None):
        a = get_object_or_404(Assignment.objects.filter(course__in=rules.visible_courses(request.user)), pk=pk)
        if self.get_queryset().filter(pk=pk).exists():
            return Response({**assignment_list(request, Assignment.objects.filter(pk=pk), True)[0], "can_manage": True})
        if not a.is_published or not rules.is_enrolled(request.user, a.course):
            raise PermissionDenied("Join the class to see its assignments.")
        return Response({**assignment_list(request, Assignment.objects.filter(pk=pk), False)[0], "can_manage": False})

    def update(self, request, *args, **kwargs):
        a = self.get_object()
        was_published = a.is_published
        s = AssignmentSerializer(a, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        if a.is_published and not was_published:
            rules.announce_assignment(a)
        return Response(s.data)

    def destroy(self, request, *args, **kwargs):
        a = self.get_object()
        audit(request, "assignment_deleted", a.course, title=a.title)
        rules.delete_submission_files(a.submissions.all())
        a.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        a = get_object_or_404(Assignment.objects.filter(course__in=rules.visible_courses(request.user)), pk=pk)
        link = request.data.get("link") or ""
        if link:
            try:
                URLValidator(schemes=["http", "https"])(link)
            except DjangoValidationError:
                return fail("That link doesn't look right. It should start with https://")
        text = str(request.data.get("text") or "")[:20000]
        upload = request.FILES.get("file")
        try:
            checked = files.check_upload(upload) if upload else None
        except ValidationError as err:
            return fail(err.detail[0] if isinstance(err.detail, list) else err.detail)
        remove = str(request.data.get("remove_file", "")).lower() in ("1", "true")
        try:
            sub = rules.submit_work(a, request.user, text, link, checked, remove)
        except rules.LearningError as err:
            return fail(err)
        return Response(SubmissionSerializer(sub, context={"request": request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get"])
    def submissions(self, request, pk=None):
        a = self.get_object()
        subs = {x.user_id: x for x in a.submissions.select_related("user", "assignment")}
        learners = Enrollment.objects.filter(course=a.course, status__in=Enrollment.ACTIVE).select_related("user").order_by("user__display_name")
        return Response([
            {"user": PersonSerializer(e.user, context={"request": request}).data,
             "submission": SubmissionSerializer(subs[e.user_id], context={"request": request}).data if e.user_id in subs else None}
            for e in learners
        ])

    @action(detail=True, methods=["post"], url_path=r"submissions/(?P<sub_id>[0-9a-f-]{36})")
    def grade(self, request, pk=None, sub_id=None):
        a = self.get_object()
        sub = get_object_or_404(Submission.objects.select_related("assignment", "user"), assignment=a, pk=sub_id)
        try:
            rules.grade_submission(sub, request.user, request.data.get("score"), request.data.get("feedback"), request.data.get("rubric_scores"))
        except rules.LearningError as err:
            return fail(err)
        return Response(SubmissionSerializer(sub, context={"request": request}).data)


    @action(detail=True, methods=["get"], url_path=r"submissions/(?P<sub_id>[0-9a-f-]{36})/file")
    def submission_file(self, request, pk=None, sub_id=None):
        sub = get_object_or_404(Submission.objects.select_related("assignment"), assignment_id=pk, pk=sub_id)
        if sub.user_id != request.user.id and not self.get_queryset().filter(pk=pk).exists():
            raise PermissionDenied("Only the learner and the teacher can open this file.")
        if not sub.file:
            raise ValidationError({"detail": "No file was attached."})
        r = FileResponse(sub.file.open("rb"), as_attachment=True, filename=sub.file_name, content_type=sub.file_type)
        r["X-Content-Type-Options"] = "nosniff"
        r["Content-Security-Policy"] = "default-src 'none'; sandbox"
        r["Cache-Control"] = "private, no-store"
        return r


class LearningCalendar(APIView):
    """GET /api/learning/calendar/?start=YYYY-MM-DD&days=31 sessions and due dates in my classes (up to 62 days)."""

    permission_classes = PERMS

    def get(self, request):
        start = parse_date(request.query_params.get("start", "")) or timezone.localdate()
        try:
            days = min(max(int(request.query_params.get("days", 31)), 1), 62)
        except ValueError:
            days = 31
        begin = timezone.make_aware(datetime.combine(start, time.min))
        return Response(rules.calendar(request.user, begin, begin + timedelta(days=days)))


class MyTodo(APIView):
    """GET /api/learning/todo/ work I still have to hand in, and (teachers) work waiting for a grade."""

    permission_classes = PERMS

    def get(self, request):
        due, to_grade = rules.todo(request.user)
        return Response({
            "due": [{"id": str(a.id), "title": a.title, "course": str(a.course_id), "course_title": a.course.title, "due_at": a.due_at, "points": a.points} for a in due],
            "to_grade": [{"id": str(r["assignment_id"]), "title": r["assignment__title"], "course_title": r["assignment__course__title"], "waiting": r["waiting"]} for r in to_grade],
        })


class MyRota(ListAPIView):
    """GET /api/rota/ upcoming sessions I teach."""

    serializer_class = SessionSerializer
    permission_classes = PERMS
    pagination_class = None

    def get_queryset(self):
        return ClassSession.objects.filter(teacher=self.request.user, starts_at__gte=timezone.now()).select_related("course", "lesson", "teacher")


class MyCertificates(ListAPIView):
    serializer_class = CertificateSerializer
    permission_classes = PERMS
    pagination_class = None

    def get_queryset(self):
        return Certificate.objects.filter(enrollment__user=self.request.user).select_related("enrollment__course__gathering_place", "enrollment__user")


class VerifyCertificate(RetrieveAPIView):
    """GET /api/certificates/<code>/ public check that a certificate is real."""

    serializer_class = CertificateSerializer
    permission_classes = [AllowAny]
    lookup_field = "code"
    queryset = Certificate.objects.select_related("enrollment__course__gathering_place", "enrollment__user").exclude(
        enrollment__user__status=User.Status.DELETED
    )
