from rest_framework import serializers

from accounts.models import User

from .models import Assignment, Certificate, ClassSession, Course, Enrollment, Lesson, Question, Quiz, Submission


class PersonSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "display_name", "photo"]


class CourseSerializer(serializers.ModelSerializer):
    gathering_place_name = serializers.CharField(source="gathering_place.name", read_only=True)
    teacher_name = serializers.CharField(source="teacher.display_name", read_only=True, default=None)
    enrolled_count = serializers.IntegerField(read_only=True, default=0)
    my_enrollment = serializers.CharField(read_only=True, default=None)
    can_manage = serializers.BooleanField(read_only=True, default=False)
    teacher = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(status=User.Status.ACTIVE), allow_null=True, required=False
    )

    class Meta:
        model = Course
        fields = [
            "id", "gathering_place", "gathering_place_name", "title", "description", "category", "teacher", "teacher_name",
            "schedule", "mode", "venue", "meeting_url", "capacity", "requires_approval", "starts_on", "ends_on",
            "is_published", "enrolled_count", "my_enrollment", "can_manage",
        ]

    def validate(self, data):
        starts = data.get("starts_on", getattr(self.instance, "starts_on", None))
        ends = data.get("ends_on", getattr(self.instance, "ends_on", None))
        if starts and ends and ends < starts:
            raise serializers.ValidationError({"ends_on": "The class can't end before it starts."})
        if self.instance and "gathering_place" in data and data["gathering_place"] != self.instance.gathering_place:
            raise serializers.ValidationError({"gathering_place": "A class can't move to another gathering place."})
        return data

    def to_representation(self, course):
        data = super().to_representation(course)
        # The meeting link is for learners and managers only, so it can't be shared around.
        if not (data["my_enrollment"] in Enrollment.ACTIVE or data["can_manage"]):
            data["meeting_url"] = ""
        return data


class LessonSerializer(serializers.ModelSerializer):
    done = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = Lesson
        fields = ["id", "course", "title", "content", "scriptures", "order", "done", "created_at", "updated_at"]
        read_only_fields = ["course"]


class SessionSerializer(serializers.ModelSerializer):
    teacher = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(status=User.Status.ACTIVE), allow_null=True, required=False
    )
    teacher_name = serializers.CharField(source="teacher.display_name", read_only=True, default=None)
    lesson_title = serializers.CharField(source="lesson.title", read_only=True, default=None)
    course_title = serializers.CharField(source="course.title", read_only=True)
    attended = serializers.IntegerField(read_only=True, default=None)

    class Meta:
        model = ClassSession
        fields = ["id", "course", "course_title", "starts_at", "lesson", "lesson_title", "teacher", "teacher_name", "note", "attended"]
        read_only_fields = ["course"]

    def validate_lesson(self, lesson):
        course = self.instance.course if self.instance else self.context["course"]
        if lesson and lesson.course_id != course.id:
            raise serializers.ValidationError("Pick a lesson from this class.")
        return lesson


class EnrollmentSerializer(serializers.ModelSerializer):
    user = PersonSerializer(read_only=True)
    certificate = serializers.CharField(source="certificate.code", read_only=True, default=None)

    class Meta:
        model = Enrollment
        fields = ["id", "user", "status", "created_at", "completed_at", "certificate"]


class QuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Question
        fields = ["id", "text", "choices", "answer", "order"]

    def validate(self, data):
        choices = data.get("choices")
        if not isinstance(choices, list) or not 2 <= len(choices) <= 6 or not all(isinstance(c, str) and c.strip() for c in choices):
            raise serializers.ValidationError({"choices": "Give 2 to 6 answer options."})
        if data.get("answer", 0) >= len(choices):
            raise serializers.ValidationError({"answer": "Pick which option is right."})
        return data


class LearnerQuestionSerializer(serializers.ModelSerializer):
    """Questions as learners see them: no right answer."""

    class Meta:
        model = Question
        fields = ["id", "text", "choices", "order"]


class QuizSerializer(serializers.ModelSerializer):
    questions = QuestionSerializer(many=True)
    best_score = serializers.IntegerField(read_only=True, default=None)
    passed = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = Quiz
        fields = ["id", "course", "lesson", "title", "pass_mark", "is_published", "questions", "best_score", "passed"]
        read_only_fields = ["course"]

    def validate_pass_mark(self, v):
        if not 1 <= v <= 100:
            raise serializers.ValidationError("Use a percent from 1 to 100.")
        return v

    def _save_questions(self, quiz, questions):
        quiz.questions.all().delete()
        Question.objects.bulk_create(
            Question(quiz=quiz, order=i, **{k: q[k] for k in ("text", "choices", "answer")}) for i, q in enumerate(questions)
        )

    def create(self, data):
        questions = data.pop("questions")
        quiz = Quiz.objects.create(**data)
        self._save_questions(quiz, questions)
        return quiz

    def update(self, quiz, data):
        questions = data.pop("questions", None)
        if questions is not None and quiz.attempts.exists():
            raise serializers.ValidationError({"questions": "People have already taken this quiz; make a new one instead."})
        quiz = super().update(quiz, data)
        if questions is not None:
            self._save_questions(quiz, questions)
        return quiz


class LearnerQuizSerializer(QuizSerializer):
    questions = LearnerQuestionSerializer(many=True, read_only=True)


class CertificateSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    course = serializers.CharField(source="enrollment.course.title")
    gathering_place = serializers.CharField(source="enrollment.course.gathering_place.name")

    class Meta:
        model = Certificate
        fields = ["code", "name", "course", "gathering_place", "created_at"]

    def get_name(self, cert):
        u = cert.enrollment.user
        return f"{u.first_name} {u.last_name}".strip() or u.display_name


class SubmissionSerializer(serializers.ModelSerializer):
    user = PersonSerializer(read_only=True)
    late = serializers.BooleanField(read_only=True)

    class Meta:
        model = Submission
        fields = ["id", "user", "text", "link", "file_name", "file_type", "submitted_at", "late", "score", "rubric_scores", "feedback", "graded_at"]


class AssignmentSerializer(serializers.ModelSerializer):
    course_title = serializers.CharField(source="course.title", read_only=True)
    submitted_count = serializers.IntegerField(read_only=True, default=None)
    ungraded_count = serializers.IntegerField(read_only=True, default=None)
    my_submission = serializers.SerializerMethodField()

    class Meta:
        model = Assignment
        fields = ["id", "course", "course_title", "lesson", "title", "instructions", "due_at", "points", "rubric", "is_published",
                  "submitted_count", "ungraded_count", "my_submission"]
        read_only_fields = ["course"]

    def get_my_submission(self, a):
        user = self.context.get("learner")
        if not user:
            return None
        sub = next((x for x in a.submissions.all() if x.user_id == user.id), None)
        return SubmissionSerializer(sub, context=self.context).data if sub else None

    def validate_points(self, v):
        if not 1 <= v <= 1000:
            raise serializers.ValidationError("Use 1 to 1000 points.")
        return v

    def validate_rubric(self, rows):
        if not isinstance(rows, list) or len(rows) > 20:
            raise serializers.ValidationError("Use up to 20 rubric rows.")
        clean = []
        for r in rows:
            criterion = str(r.get("criterion", "")).strip() if isinstance(r, dict) else ""
            points = r.get("points") if isinstance(r, dict) else None
            if not criterion or len(criterion) > 200:
                raise serializers.ValidationError("Each rubric row needs a short description (up to 200 characters).")
            if not isinstance(points, int) or isinstance(points, bool) or not 1 <= points <= 1000:
                raise serializers.ValidationError("Each rubric row needs 1 to 1000 points.")
            clean.append({"criterion": criterion, "points": points})
        if self.instance and clean != self.instance.rubric and self.instance.submissions.filter(graded_at__isnull=False).exists():
            raise serializers.ValidationError("Some work has been graded with this rubric, so it can't change now.")
        return clean

    def validate(self, data):
        if data.get("rubric"):
            data["points"] = sum(r["points"] for r in data["rubric"])  # the rubric decides the total
            if data["points"] > 1000:
                raise serializers.ValidationError({"rubric": "The rubric adds up to more than 1000 points."})
        return data

    def validate_lesson(self, lesson):
        course = self.instance.course if self.instance else self.context["course"]
        if lesson and lesson.course_id != course.id:
            raise serializers.ValidationError("Pick a lesson from this class.")
        return lesson
