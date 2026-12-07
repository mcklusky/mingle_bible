from unittest.mock import patch

from django.test import override_settings
from learning.models import Lesson
from learning.tests import LearningFixture

from . import ai
from .models import AssistUse

URL = "/api/study-helper/"


@override_settings(ANTHROPIC_API_KEY="test-key", AI_DAILY_LIMIT=2)
class StudyHelperTests(LearningFixture):
    def setUp(self):
        super().setUp()
        self.user = self.member("+233240000101", self.a1)
        self.client = self.client_for(self.user)

    @patch("assist.ai.ask", return_value=("Faith is trust in Christ.", 120, 40))
    def test_answer_is_returned_and_counted(self, ask):
        r = self.client.post(URL, {"mode": "explain", "text": "Hebrews 11:1"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json(), {"answer": "Faith is trust in Christ.", "remaining": 1})
        ask.assert_called_once_with("explain", "Hebrews 11:1", "")
        self.assertEqual(AssistUse.objects.get().output_tokens, 40)

    @patch("assist.ai.ask", return_value=("ok", 1, 1))
    def test_daily_limit(self, ask):
        for _ in range(2):
            self.assertEqual(self.client.post(URL, {"mode": "ask", "text": "What is grace?"}, format="json").status_code, 200)
        r = self.client.post(URL, {"mode": "ask", "text": "What is grace?"}, format="json")
        self.assertEqual(r.status_code, 429)
        self.assertEqual(ask.call_count, 2)
        self.assertEqual(self.client.get(URL).json()["remaining"], 0)

    def test_needs_text_or_lesson_and_valid_mode(self):
        self.assertEqual(self.client.post(URL, {"mode": "explain"}, format="json").status_code, 400)
        self.assertEqual(self.client.post(URL, {"mode": "poem", "text": "x"}, format="json").status_code, 400)

    @patch("assist.ai.ask", return_value=("ok", 1, 1))
    def test_lesson_context_only_from_visible_courses(self, ask):
        hidden = Lesson.objects.create(course=self.course(title="Hidden", is_published=False), title="Secret", content="x")
        self.assertEqual(self.client.post(URL, {"mode": "quiz", "lesson": str(hidden.pk)}, format="json").status_code, 404)
        lesson = Lesson.objects.create(course=self.course(), title="Nephi's courage", scriptures="1 Nephi 3:7", content="Go and do.")
        r = self.client.post(URL, {"mode": "quiz", "lesson": str(lesson.pk)}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertIn("1 Nephi 3:7", ask.call_args.args[2])

    @patch("assist.ai.ask", side_effect=ai.AssistError("busy"))
    def test_ai_failure_is_not_counted(self, ask):
        r = self.client.post(URL, {"mode": "ask", "text": "Why pray?"}, format="json")
        self.assertEqual(r.status_code, 503)
        self.assertEqual(r.json()["detail"], "busy")
        self.assertFalse(AssistUse.objects.exists())

    @override_settings(ANTHROPIC_API_KEY="")
    def test_off_without_key(self):
        self.assertFalse(self.client.get(URL).json()["enabled"])
        self.assertEqual(self.client.post(URL, {"mode": "ask", "text": "x"}, format="json").status_code, 503)

    def test_requires_sign_in(self):
        self.client = type(self.client)()
        self.assertEqual(self.client.get(URL).status_code, 401)


class AskWrapperTests(LearningFixture):
    """ai.ask with the SDK mocked: request shape, text extraction, refusal handling."""

    def fake_client(self, msg):
        from unittest.mock import MagicMock
        client = MagicMock()
        client.beta.messages.stream.return_value.__enter__.return_value.get_final_message.return_value = msg
        return client

    def msg(self, stop="end_turn", blocks=(("thinking", ""), ("text", "Grace is God's help."))):
        from types import SimpleNamespace as NS
        return NS(stop_reason=stop, content=[NS(type=t, text=x) for t, x in blocks], usage=NS(input_tokens=9, output_tokens=5))

    @override_settings(ANTHROPIC_API_KEY="k", AI_MODEL="claude-opus-5-5")
    def test_text_blocks_only_and_request_shape(self):
        client = self.fake_client(self.msg())
        with patch("assist.ai.anthropic.Anthropic", return_value=client):
            self.assertEqual(ai.ask("ask", "What is grace?", "Lesson 1"), ("Grace is God's help.", 9, 5))
        kw = client.beta.messages.stream.call_args.kwargs
        self.assertEqual(kw["model"], "claude-opus-5-5")
        self.assertEqual(kw["system"], ai.SYSTEM)
        self.assertEqual(kw["fallbacks"], "default")
        content = kw["messages"][0]["content"]
        self.assertIn("<lesson>\nLesson 1\n</lesson>", content)
        self.assertIn("<request>\nWhat is grace?\n</request>", content)

    @override_settings(ANTHROPIC_API_KEY="k")
    def test_refusal_becomes_friendly_error(self):
        with patch("assist.ai.anthropic.Anthropic", return_value=self.fake_client(self.msg(stop="refusal", blocks=()))):
            with self.assertRaisesMessage(ai.AssistError, "can't help"):
                ai.ask("ask", "x")
