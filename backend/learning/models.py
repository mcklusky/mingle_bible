import secrets

from django.conf import settings
from django.db import models

from org.models import GatheringPlace, TimeStamped

from .files import private_storage


class Course(TimeStamped):
    """A class (06-Data-Model 'Class'): institute, Come Follow Me, Pathway or skills, run at one gathering place."""

    class Category(models.TextChoices):
        INSTITUTE = "institute"
        COME_FOLLOW_ME = "come_follow_me", "Come, Follow Me"
        PATHWAY = "pathway", "PathwayConnect"
        SKILLS = "skills"

    class Mode(models.TextChoices):
        IN_PERSON = "in_person", "In person"
        ONLINE = "online"

    gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.PROTECT, related_name="courses")
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    category = models.CharField(max_length=20, choices=Category.choices)
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="courses_taught")
    schedule = models.CharField(max_length=120, blank=True, help_text='e.g. "Tuesdays 6–7:30 pm"')
    mode = models.CharField(max_length=10, choices=Mode.choices, default=Mode.IN_PERSON)
    venue = models.CharField(max_length=120, blank=True)
    meeting_url = models.URLField(blank=True, help_text="Online classes; shown to enrolled learners only")
    capacity = models.PositiveIntegerField(null=True, blank=True)
    requires_approval = models.BooleanField(default=False)
    starts_on = models.DateField(null=True, blank=True)
    ends_on = models.DateField(null=True, blank=True)
    is_published = models.BooleanField(default=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")

    class Meta:
        ordering = ["starts_on", "title"]

    def __str__(self):
        return self.title


class Lesson(TimeStamped):
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="lessons")
    title = models.CharField(max_length=120)
    content = models.TextField(blank=True, help_text="Plain text with line breaks; cached on the device for offline reading")
    scriptures = models.CharField(max_length=255, blank=True)
    order = models.PositiveSmallIntegerField(default=0)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")

    class Meta:
        ordering = ["order", "created_at"]

    def __str__(self):
        return self.title


class ClassSession(TimeStamped):
    """One meeting of a course. `teacher` is the rota: who teaches this session (defaults to the course teacher)."""

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="sessions")
    starts_at = models.DateTimeField()
    lesson = models.ForeignKey(Lesson, on_delete=models.SET_NULL, null=True, blank=True, related_name="sessions")
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="sessions_taught")
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["starts_at"]


class Enrollment(TimeStamped):
    class Status(models.TextChoices):
        PENDING = "pending"
        ENROLLED = "enrolled"
        COMPLETED = "completed"
        DROPPED = "dropped"
        REJECTED = "rejected"

    ACTIVE = [Status.ENROLLED, Status.COMPLETED]

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="enrollments")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="enrollments")
    status = models.CharField(max_length=10, choices=Status.choices)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["course", "user"], name="one_enrollment_per_user")]


class SessionAttendance(TimeStamped):
    class Method(models.TextChoices):
        QR = "qr"
        MANUAL = "manual"

    session = models.ForeignKey(ClassSession, on_delete=models.CASCADE, related_name="attendance")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="class_attendance")
    method = models.CharField(max_length=10, choices=Method.choices)
    marked_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["session", "user"], name="one_attendance_per_session")]


class LessonProgress(TimeStamped):
    lesson = models.ForeignKey(Lesson, on_delete=models.CASCADE, related_name="progress")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="lesson_progress")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["lesson", "user"], name="one_progress_per_lesson")]


class Quiz(TimeStamped):
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="quizzes")
    lesson = models.ForeignKey(Lesson, on_delete=models.SET_NULL, null=True, blank=True, related_name="quizzes")
    title = models.CharField(max_length=120)
    pass_mark = models.PositiveSmallIntegerField(default=70, help_text="Percent")
    is_published = models.BooleanField(default=False)

    class Meta:
        verbose_name_plural = "quizzes"
        ordering = ["created_at"]


class Question(TimeStamped):
    quiz = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name="questions")
    text = models.CharField(max_length=500)
    choices = models.JSONField(help_text='["option A", "option B", ...]')
    answer = models.PositiveSmallIntegerField(help_text="Index of the right choice; never sent to learners")
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order", "created_at"]


class Attempt(TimeStamped):
    quiz = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name="attempts")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="quiz_attempts")
    answers = models.JSONField()
    score = models.PositiveSmallIntegerField(help_text="Percent")
    passed = models.BooleanField()


class Assignment(TimeStamped):
    """Work learners hand in by a due date; the teacher grades it out of `points`."""

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="assignments")
    lesson = models.ForeignKey(Lesson, on_delete=models.SET_NULL, null=True, blank=True, related_name="assignments")
    title = models.CharField(max_length=120)
    instructions = models.TextField(blank=True)
    due_at = models.DateTimeField(null=True, blank=True)
    points = models.PositiveSmallIntegerField(default=10)
    rubric = models.JSONField(default=list, blank=True, help_text='[{"criterion": "...", "points": 5}, ...]; points is then their total')
    is_published = models.BooleanField(default=False)

    class Meta:
        ordering = [models.F("due_at").asc(nulls_last=True), "created_at"]


class Submission(TimeStamped):
    """One per learner per assignment; resubmitting replaces it until it is graded."""

    assignment = models.ForeignKey(Assignment, on_delete=models.CASCADE, related_name="submissions")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="submissions")
    text = models.TextField(blank=True)
    link = models.URLField(blank=True, help_text="e.g. a shared document")
    file = models.FileField(storage=private_storage, upload_to="submissions/%Y/%m/", blank=True)
    file_name = models.CharField(max_length=100, blank=True)
    file_type = models.CharField(max_length=100, blank=True)
    submitted_at = models.DateTimeField()
    score = models.PositiveSmallIntegerField(null=True, blank=True)
    rubric_scores = models.JSONField(null=True, blank=True, help_text="Points per rubric criterion, in order")
    feedback = models.TextField(blank=True)
    graded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    graded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["assignment", "user"], name="one_submission_per_assignment")]

    @property
    def late(self):
        return bool(self.assignment.due_at and self.submitted_at > self.assignment.due_at)


def certificate_code():
    return secrets.token_hex(5).upper()


class Certificate(TimeStamped):
    enrollment = models.OneToOneField(Enrollment, on_delete=models.CASCADE, related_name="certificate")
    code = models.CharField(max_length=12, unique=True, default=certificate_code, help_text="Printed on the certificate; anyone can verify it")
    issued_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
