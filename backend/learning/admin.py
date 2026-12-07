from django.contrib import admin

from .models import Attempt, Certificate, ClassSession, Course, Enrollment, Lesson, Question, Quiz


class LessonInline(admin.TabularInline):
    model = Lesson
    fields = ["order", "title", "scriptures"]
    extra = 0


class SessionInline(admin.TabularInline):
    model = ClassSession
    fields = ["starts_at", "lesson", "teacher", "note"]
    raw_id_fields = ["teacher"]
    extra = 0


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ["title", "category", "gathering_place", "teacher", "starts_on", "is_published"]
    list_filter = ["category", "is_published", "gathering_place"]
    search_fields = ["title"]
    raw_id_fields = ["teacher", "created_by"]
    inlines = [LessonInline, SessionInline]


@admin.register(Enrollment)
class EnrollmentAdmin(admin.ModelAdmin):
    list_display = ["course", "user", "status", "completed_at"]
    list_filter = ["status"]
    raw_id_fields = ["user", "course"]


class QuestionInline(admin.TabularInline):
    model = Question
    extra = 0


@admin.register(Quiz)
class QuizAdmin(admin.ModelAdmin):
    list_display = ["title", "course", "pass_mark", "is_published"]
    inlines = [QuestionInline]


@admin.register(Certificate)
class CertificateAdmin(admin.ModelAdmin):
    list_display = ["code", "enrollment", "created_at"]
    search_fields = ["code"]
    readonly_fields = ["code"]


admin.site.register(Attempt, list_display=["quiz", "user", "score", "passed", "created_at"])
