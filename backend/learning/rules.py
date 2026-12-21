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


def submit_work(assignment, user, text, link):
    if not assignment.is_published or not is_enrolled(user, assignment.course):
        raise LearningError("Join the class to hand in its assignments.")
    if not (text or "").strip() and not link:
        raise LearningError("Write your answer or add a link.")
    with transaction.atomic():
        sub, created = Submission.objects.select_for_update().get_or_create(
            assignment=assignment, user=user, defaults={"text": text, "link": link, "submitted_at": timezone.now()}
        )
        if not created:
            if sub.graded_at:
                raise LearningError("This has been graded already, so it can't be changed.")
            sub.text, sub.link, sub.submitted_at = text, link, timezone.now()
            sub.save(update_fields=["text", "link", "submitted_at", "updated_at"])
    return sub


def grade_submission(sub, by, score, feedback):
    if not isinstance(score, int) or isinstance(score, bool) or not 0 <= score <= sub.assignment.points:
        raise LearningError(f"Give a score from 0 to {sub.assignment.points}.")
    first = sub.graded_at is None
    sub.score, sub.feedback, sub.graded_by, sub.graded_at = score, (feedback or "").strip(), by, timezone.now()
    sub.save(update_fields=["score", "feedback", "graded_by", "graded_at", "updated_at"])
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
