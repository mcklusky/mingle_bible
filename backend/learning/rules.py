"""Who manages, sees and joins classes, and the enrollment / attendance / quiz / completion rules."""
from django.db import IntegrityError, models, transaction
from django.db.models import Q
from django.utils import timezone

from accounts.models import User
from accounts.permissions import EVENT_MANAGER_ROLES, MODERATOR_ROLES, scoped_places

from notifications.models import Notification
from notifications.service import notify

from .models import Assignment, Attempt, Certificate, ClassSession, Course, Enrollment, SessionAttendance, Submission

E = Enrollment.Status
CAN_JOIN = (User.Status.ACTIVE, User.Status.LIMITED)


class LearningError(Exception):
    pass


def managed_courses(user):
    """Leaders who run events at the course's gathering place, and the course's own teacher (while active)."""
    q = Q(gathering_place__in=scoped_places(user, EVENT_MANAGER_ROLES)["gathering_place"])
    if user.status == User.Status.ACTIVE:
        q |= Q(teacher=user)
    return Course.objects.filter(q)


def moderated_courses(user):
    return Course.objects.filter(gathering_place__in=scoped_places(user, MODERATOR_ROLES)["gathering_place"])


def my_courses(user):
    """Courses the user is enrolled in (or finished) or teaches a session of."""
    return Course.objects.filter(
        Q(enrollments__user=user, enrollments__status__in=Enrollment.ACTIVE) | Q(teacher=user) | Q(sessions__teacher=user)
    ).distinct()


def visible_courses(user):
    """Published courses are open to everyone signed up (like gathering place events); drafts to their managers."""
    return Course.objects.filter(Q(is_published=True) | Q(pk__in=managed_courses(user).values("pk")))


def is_enrolled(user, course):
    return Enrollment.objects.filter(course=course, user=user, status__in=Enrollment.ACTIVE).exists()


def can_take_attendance(user, session):
    return session.teacher_id == user.id or managed_courses(user).filter(pk=session.course_id).exists()


def enroll(course_id, user):
    if user.status not in CAN_JOIN:
        raise LearningError("Your account can't join classes right now.")
    with transaction.atomic():
        course = Course.objects.select_for_update().get(pk=course_id)
        if not course.is_published:
            raise LearningError("This class isn't open yet.")
        if course.ends_on and course.ends_on < timezone.localdate():
            raise LearningError("This class has finished.")
        current = Enrollment.objects.filter(course=course, user=user).first()
        if current and current.status in (E.PENDING, E.ENROLLED, E.COMPLETED):
            return current
        if current and current.status == E.REJECTED:
            raise LearningError("Your request to join this class was declined.")
        taken = course.enrollments.filter(status=E.ENROLLED).count()
        if course.capacity is not None and taken >= course.capacity:
            raise LearningError("This class is full.")
        status = E.PENDING if course.requires_approval else E.ENROLLED
        if current:
            current.status = status
            current.save(update_fields=["status", "updated_at"])
            return current
        return Enrollment.objects.create(course=course, user=user, status=status)


def drop(course_id, user):
    n = Enrollment.objects.filter(course_id=course_id, user=user, status__in=(E.PENDING, E.ENROLLED)).update(
        status=E.DROPPED, updated_at=timezone.now()
    )
    if not n:
        raise LearningError("You are not in this class.")


def decide(enrollment, approve):
    if enrollment.status != E.PENDING:
        raise LearningError("This request is not waiting for a decision.")
    with transaction.atomic():
        course = Course.objects.select_for_update().get(pk=enrollment.course_id)
        if approve and course.capacity is not None and course.enrollments.filter(status=E.ENROLLED).count() >= course.capacity:
            raise LearningError("The class is full. Raise the capacity first.")
        enrollment.status = E.ENROLLED if approve else E.REJECTED
        enrollment.save(update_fields=["status", "updated_at"])
    return enrollment


def complete(enrollment, by):
    """Teacher marks a learner as finished; issues the certificate once."""
    if enrollment.status not in (E.ENROLLED, E.COMPLETED):
        raise LearningError("Only enrolled learners can complete the class.")
    with transaction.atomic():
        if enrollment.status != E.COMPLETED:
            enrollment.status, enrollment.completed_at = E.COMPLETED, timezone.now()
            enrollment.save(update_fields=["status", "completed_at", "updated_at"])
        cert, _ = Certificate.objects.get_or_create(enrollment=enrollment, defaults={"issued_by": by})
    return cert


def mark_attendance(session, learner, by, method):
    if not is_enrolled(learner, session.course):
        raise LearningError("This person is not enrolled in the class.")
    try:
        with transaction.atomic():
            return SessionAttendance.objects.create(session=session, user=learner, method=method, marked_by=by), True
    except IntegrityError:
        return SessionAttendance.objects.get(session=session, user=learner), False


def grade(quiz, answers):
    """Score a list of chosen indexes against the quiz; returns (percent, passed)."""
    questions = list(quiz.questions.all())
    if not questions:
        raise LearningError("This quiz has no questions yet.")
    if not isinstance(answers, list) or len(answers) != len(questions):
        raise LearningError("Answer every question.")
    right = sum(1 for q, a in zip(questions, answers) if a == q.answer)
    score = round(100 * right / len(questions))
    return score, score >= quiz.pass_mark


def submit_attempt(quiz, user, answers):
    if not is_enrolled(user, quiz.course):
        raise LearningError("Join the class to take its quizzes.")
    score, passed = grade(quiz, answers)
    return Attempt.objects.create(quiz=quiz, user=user, answers=answers, score=score, passed=passed)


def progress(user, course):
    """Learning progress for one learner in one course."""
    lessons = course.lessons.count()
    held = ClassSession.objects.filter(course=course, starts_at__lte=timezone.now()).count()
    quizzes = course.quizzes.filter(is_published=True)
    return {
        "lessons_done": user.lesson_progress.filter(lesson__course=course).count(),
        "lessons_total": lessons,
        "sessions_attended": SessionAttendance.objects.filter(session__course=course, user=user).count(),
        "sessions_held": held,
        "quizzes_passed": quizzes.filter(attempts__user=user, attempts__passed=True).distinct().count(),
        "quizzes_total": quizzes.count(),
        "assignments_done": Submission.objects.filter(assignment__course=course, assignment__is_published=True, user=user).count(),
        "assignments_total": course.assignments.filter(is_published=True).count(),
    }


def submit_work(assignment, user, text, link, upload=None, remove_file=False):
    """upload: (file, name, mime) from files.check_upload. Returns the submission."""
    if not assignment.is_published or not is_enrolled(user, assignment.course):
        raise LearningError("Join the class to hand in its assignments.")
    old_file = None
    with transaction.atomic():
        sub = Submission.objects.select_for_update().filter(assignment=assignment, user=user).first()
        if sub and sub.graded_at:
            raise LearningError("This has been graded already, so it can't be changed.")
        sub = sub or Submission(assignment=assignment, user=user)
        if (upload or remove_file) and sub.file:
            old_file = sub.file.name
            sub.file, sub.file_name, sub.file_type = "", "", ""
        if not (text or "").strip() and not link and not upload and not sub.file:
            raise LearningError("Write your answer, add a link or attach a file.")
        sub.text, sub.link, sub.submitted_at = text, link, timezone.now()
        if upload:
            f, sub.file_name, sub.file_type = upload
            sub.file.save(sub.file_name, f, save=False)
        sub.save()
    if old_file:
        transaction.on_commit(lambda: Submission.file.field.storage.delete(old_file))
    return sub


def delete_submission_files(submissions):
    """Remove hand-in files from disk once the rows are gone (call before deleting them)."""
    names = [n for n in submissions.exclude(file="").values_list("file", flat=True)]
    storage = Submission.file.field.storage
    transaction.on_commit(lambda: [storage.delete(n) for n in names])


def grade_submission(sub, by, score, feedback, rubric_scores=None):
    """With a rubric, score is the total of rubric_scores (one per criterion); without, score is given directly."""
    rubric = sub.assignment.rubric
    if rubric:
        if not isinstance(rubric_scores, list) or len(rubric_scores) != len(rubric):
            raise LearningError("Score every rubric row.")
        for value, row in zip(rubric_scores, rubric):
            if not isinstance(value, int) or isinstance(value, bool) or not 0 <= value <= row["points"]:
                raise LearningError(f"{row['criterion']}: give 0 to {row['points']} points.")
        score = sum(rubric_scores)
    else:
        rubric_scores = None
        if not isinstance(score, int) or isinstance(score, bool) or not 0 <= score <= sub.assignment.points:
            raise LearningError(f"Give a score from 0 to {sub.assignment.points}.")
    first = sub.graded_at is None
    sub.score, sub.rubric_scores, sub.feedback, sub.graded_by, sub.graded_at = score, rubric_scores, (feedback or "").strip(), by, timezone.now()
    sub.save(update_fields=["score", "rubric_scores", "feedback", "graded_by", "graded_at", "updated_at"])
    if first:
        a = sub.assignment
        notify([sub.user], Notification.Type.CLASS, f"Graded: {a.title}", f"{score} of {a.points} points", f"/learn/assignments/{a.pk}")
    return sub


def announce_assignment(assignment):
    """Tell enrolled learners about a newly published assignment."""
    learners = User.objects.filter(enrollments__course=assignment.course, enrollments__status=E.ENROLLED)
    due = f"Due {timezone.localtime(assignment.due_at):%a %d %b, %H:%M}" if assignment.due_at else "No due date"
    notify(learners, Notification.Type.CLASS, f"New assignment: {assignment.title}", f"{assignment.course.title} · {due}",
           f"/learn/assignments/{assignment.pk}")


def todo(user):
    """Published work in my classes that I haven't handed in, soonest first; and, for teachers, work waiting for a grade."""
    enrolled = Course.objects.filter(enrollments__user=user, enrollments__status=E.ENROLLED)
    due = (
        Assignment.objects.filter(course__in=enrolled, is_published=True)
        .exclude(submissions__user=user)
        .select_related("course")
    )
    to_grade = (
        Submission.objects.filter(assignment__course__in=managed_courses(user), graded_at__isnull=True)
        .values("assignment_id", "assignment__title", "assignment__course__title")
        .annotate(waiting=models.Count("id"))
        .order_by("assignment__course__title")
    )
    return list(due[:20]), list(to_grade[:20])



def calendar(user, start, end):
    """Class sessions and assignment due dates between start and end, for classes I'm in, teach or manage."""
    mine = Course.objects.filter(
        Q(enrollments__user=user, enrollments__status__in=Enrollment.ACTIVE) | Q(pk__in=managed_courses(user).values("pk"))
    ).distinct()
    managed = set(managed_courses(user).values_list("pk", flat=True))
    sessions = ClassSession.objects.filter(
        Q(course__in=mine) | Q(teacher=user), starts_at__gte=start, starts_at__lt=end
    ).select_related("course", "lesson").distinct()
    due = Assignment.objects.filter(course__in=mine, due_at__gte=start, due_at__lt=end).select_related("course")
    items = [
        {"kind": "session", "id": str(x.id), "title": x.lesson.title if x.lesson else "Class", "course": str(x.course_id),
         "course_title": x.course.title, "at": x.starts_at, "note": x.note, "teaching": x.teacher_id == user.id}
        for x in sessions
    ] + [
        {"kind": "assignment", "id": str(a.id), "title": a.title, "course": str(a.course_id), "course_title": a.course.title,
         "at": a.due_at, "note": f"{a.points} points", "teaching": False}
        for a in due if a.is_published or a.course_id in managed
    ]
    return sorted(items, key=lambda i: i["at"])
