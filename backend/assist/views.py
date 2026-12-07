from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOnboarded
from learning.models import Lesson
from learning.rules import visible_courses

from . import ai
from .models import AssistUse


class AskSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=list(ai.MODES))
    text = serializers.CharField(max_length=3000, required=False, allow_blank=True, trim_whitespace=True)
    lesson = serializers.UUIDField(required=False)

    def validate(self, data):
        if not data.get("text") and not data.get("lesson"):
            raise serializers.ValidationError({"text": "Type a verse, topic or question."})
        return data


def remaining(user):
    used = AssistUse.objects.filter(user=user, created_at__gte=timezone.now() - timedelta(days=1)).count()
    return max(0, settings.AI_DAILY_LIMIT - used)


class StudyHelper(APIView):
    """GET: is the helper on and how many questions are left. POST {mode, text?, lesson?}: ask it."""

    permission_classes = [IsAuthenticated, IsOnboarded]

    def get(self, request):
        on = bool(settings.ANTHROPIC_API_KEY)
        return Response({"enabled": on, "remaining": remaining(request.user) if on else 0, "limit": settings.AI_DAILY_LIMIT})

    def post(self, request):
        if not settings.ANTHROPIC_API_KEY:
            return Response({"detail": "The study helper isn't switched on yet."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        s = AskSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        left = remaining(request.user)
        if not left:
            return Response({"detail": f"You've used all {settings.AI_DAILY_LIMIT} study helper questions for today. Come back tomorrow."},
                            status=status.HTTP_429_TOO_MANY_REQUESTS)
        context = ""
        if s.validated_data.get("lesson"):
            lesson = Lesson.objects.filter(pk=s.validated_data["lesson"], course__in=visible_courses(request.user)).first()
            if not lesson:
                return Response({"detail": "Lesson not found."}, status=status.HTTP_404_NOT_FOUND)
            context = "\n".join(filter(None, [lesson.title, lesson.scriptures, lesson.content[:6000]]))
        mode = s.validated_data["mode"]
        try:
            answer, tin, tout = ai.ask(mode, s.validated_data.get("text", ""), context)
        except ai.AssistError as e:
            return Response({"detail": str(e)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        AssistUse.objects.create(user=request.user, mode=mode, input_tokens=tin, output_tokens=tout)
        return Response({"answer": answer, "remaining": left - 1})
