from django.contrib import admin
from common.admin_base import ModelAdmin
from unfold.admin import TabularInline

from .models import Assignment, Attempt, Certificate, ClassSession, Course, Enrollment, Lesson, Question, Quiz, Submission


class LessonInline(TabularInline):
    model = Lesson
    fields = ["order", "title", "scriptures"]
    extra = 0


class SessionInline(TabularInline):
    model = ClassSession
    fields = ["starts_at", "lesson", "teacher", "note"]
    raw_id_fields = ["teacher"]
    extra = 0


@admin.register(Course)
class CourseAdmin(ModelAdmin):
    list_display = ["title", "category", "gathering_place", "teacher", "starts_on", "is_published"]
    list_filter = ["category", "is_published", "gathering_place"]
    search_fields = ["title"]
    raw_id_fields = ["teacher", "created_by"]
    inlines = [LessonInline, SessionInline]


@admin.register(Enrollment)
class EnrollmentAdmin(ModelAdmin):
    list_display = ["course", "user", "status", "completed_at"]
    list_filter = ["status"]
    raw_id_fields = ["user", "course"]


class QuestionInline(TabularInline):
    model = Question
    extra = 0


@admin.register(Quiz)
class QuizAdmin(ModelAdmin):
    list_display = ["title", "course", "pass_mark", "is_published"]
    inlines = [QuestionInline]


@admin.register(Certificate)
class CertificateAdmin(ModelAdmin):
    list_display = ["code", "enrollment", "created_at"]
    search_fields = ["code"]
    readonly_fields = ["code"]


admin.site.register(Attempt, ModelAdmin, list_display=["quiz", "user", "score", "passed", "created_at"])


@admin.register(Assignment)
class AssignmentAdmin(ModelAdmin):
    list_display = ["title", "course", "due_at", "points", "is_published"]
    list_filter = ["is_published"]
    search_fields = ["title", "course__title"]


@admin.register(Submission)
class SubmissionAdmin(ModelAdmin):
    list_display = ["assignment", "user", "submitted_at", "score", "graded_at"]
    raw_id_fields = ["user", "graded_by"]
    search_fields = ["assignment__title", "user__display_name"]
