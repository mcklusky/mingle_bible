import os
import tempfile
from datetime import timedelta

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings

from django.utils import timezone

from accounts import qr
from events.tests import EventFixture
from moderation.models import AuditLog

from notifications.models import Notification

from .models import Course, Enrollment, Submission


class LearningFixture(EventFixture):
    def setUp(self):
        super().setUp()
        self.teacher = self.member("+233240000050", self.a1)

    def course(self, **kw):
        data = dict(gathering_place=str(self.gp.id), title="Institute: Book of Mormon", category="institute",
                    teacher=str(self.teacher.id), is_published=True, meeting_url="https://meet.example/abc", mode="online")
        data.update(kw)
        r = self.client_for(self.gp_admin).post("/api/courses/", data, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        return Course.objects.get(pk=r.json()["id"])

    def enroll(self, user, course):
        return self.client_for(user).post(f"/api/courses/{course.id}/enroll/")


class CourseTests(LearningFixture):
    def test_who_can_create_and_manage(self):
        r = self.client_for(self.m_a1).post("/api/courses/", {"gathering_place": str(self.gp.id), "title": "x", "category": "skills"}, format="json")
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.client_for(self.gp_admin).get("/api/courses/places/").json()[0]["id"], str(self.gp.id))
        self.assertEqual(self.client_for(self.m_a1).get("/api/courses/places/").json(), [])
        names = [p["display_name"] for p in self.client_for(self.gp_admin).get(f"/api/courses/teachers/?gathering_place={self.gp.id}").json()]
        self.assertIn(self.teacher.display_name, names)
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/courses/teachers/?gathering_place={self.gp.id}").status_code, 403)
        c = self.course()
        self.assertTrue(AuditLog.objects.filter(action="course_created").exists())
        # the teacher manages their class; an ordinary member can't
        self.assertEqual(self.client_for(self.teacher).patch(f"/api/courses/{c.id}/", {"schedule": "Tue 6pm"}, format="json").status_code, 200)
        self.assertEqual(self.client_for(self.m_a1).patch(f"/api/courses/{c.id}/", {"schedule": "x"}, format="json").status_code, 404)

    def test_drafts_hidden_and_meeting_link_for_learners_only(self):
        draft = self.course(is_published=False, title="Draft")
        c = self.course()
        titles = {x["title"] for x in self.client_for(self.m_a1).get("/api/courses/").json()}
        self.assertEqual(titles, {c.title})
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/courses/{draft.id}/").status_code, 404)
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/courses/{c.id}/").json()["meeting_url"], "")
        self.enroll(self.m_a1, c)
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/courses/{c.id}/").json()["meeting_url"], "https://meet.example/abc")

    def test_enrollment_capacity_and_approval(self):
        c = self.course(capacity=1)
        self.assertEqual(self.enroll(self.m_a1, c).json()["status"], "enrolled")
        self.assertEqual(self.enroll(self.m_a2, c).status_code, 400)  # full
        self.client_for(self.m_a1).post(f"/api/courses/{c.id}/drop/")
        self.assertEqual(self.enroll(self.m_a2, c).json()["status"], "enrolled")

        gated = self.course(title="Mission prep", requires_approval=True)
        self.assertEqual(self.enroll(self.friend, gated).json()["status"], "pending")
        e = Enrollment.objects.get(course=gated, user=self.friend)
        r = self.client_for(self.teacher).post(f"/api/courses/{gated.id}/enrollments/{e.id}/", {"action": "approve"}, format="json")
        self.assertEqual(r.json()["status"], "enrolled")
        pending = self.member("+233240000051", self.a1, status="pending")
        self.assertEqual(self.enroll(pending, gated).status_code, 400)


class LessonQuizTests(LearningFixture):
    def test_lessons_locked_until_enrolled_and_progress(self):
        c = self.course()
        r = self.client_for(self.teacher).post(f"/api/courses/{c.id}/lessons/", {"title": "1 Nephi 1", "content": "Read it"}, format="json")
        lesson_id = r.json()["id"]
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/courses/{c.id}/lessons/").json()[0]["content"], "")
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/lessons/{lesson_id}/").status_code, 403)
        self.enroll(self.m_a1, c)
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/lessons/{lesson_id}/").json()["content"], "Read it")
        self.client_for(self.m_a1).post(f"/api/lessons/{lesson_id}/done/")
        p = self.client_for(self.m_a1).get(f"/api/courses/{c.id}/progress/").json()
        self.assertEqual((p["lessons_done"], p["lessons_total"], p["status"]), (1, 1, "enrolled"))

    def test_quiz_hides_answers_and_grades(self):
        c = self.course()
        quiz = {"title": "Week 1", "pass_mark": 50, "is_published": True, "questions": [
            {"text": "Who wrote 1 Nephi?", "choices": ["Nephi", "Alma"], "answer": 0},
            {"text": "Where?", "choices": ["Jerusalem", "Zarahemla", "Rome"], "answer": 0},
        ]}
        bad = dict(quiz, questions=[{"text": "?", "choices": ["only one"], "answer": 0}])
        self.assertEqual(self.client_for(self.teacher).post(f"/api/courses/{c.id}/quizzes/", bad, format="json").status_code, 400)
        qid = self.client_for(self.teacher).post(f"/api/courses/{c.id}/quizzes/", quiz, format="json").json()["id"]
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/quizzes/{qid}/").status_code, 403)
        self.enroll(self.m_a1, c)
        learner_view = self.client_for(self.m_a1).get(f"/api/quizzes/{qid}/").json()
        self.assertNotIn("answer", learner_view["questions"][0])
        self.assertEqual(self.client_for(self.m_a1).post(f"/api/quizzes/{qid}/attempt/", {"answers": [0]}, format="json").status_code, 400)
        r = self.client_for(self.m_a1).post(f"/api/quizzes/{qid}/attempt/", {"answers": [0, 1]}, format="json").json()
        self.assertEqual((r["score"], r["passed"]), (50, True))
        listed = self.client_for(self.m_a1).get(f"/api/courses/{c.id}/quizzes/").json()[0]
        self.assertEqual((listed["best_score"], listed["passed"]), (50, True))
        # questions are locked once people have answered
        self.assertEqual(self.client_for(self.teacher).patch(f"/api/quizzes/{qid}/", quiz, format="json").status_code, 400)


class AttendanceCertificateTests(LearningFixture):
    def test_rota_attendance_and_certificate(self):
        c = self.course()
        sub = self.member("+233240000052", self.a1)
        r = self.client_for(self.teacher).post(f"/api/courses/{c.id}/sessions/", {
            "starts_at": (self.now + timedelta(days=1)).isoformat(), "teacher": str(sub.id)}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        sid = r.json()["id"]
        self.assertEqual([s["id"] for s in self.client_for(sub).get("/api/rota/").json()], [sid])

        self.enroll(self.m_a1, c)
        payload = qr.payload(self.m_a1)
        url = f"/api/class-sessions/{sid}/attendance/"
        self.assertEqual(self.client_for(self.m_a2).post(url, {"payload": payload}, format="json").status_code, 403)
        self.assertFalse(self.client_for(sub).post(url, {"payload": payload}, format="json").json()["already"])
        self.assertTrue(self.client_for(sub).post(url, {"user_id": str(self.m_a1.id)}, format="json").json()["already"])
        self.assertEqual(self.client_for(sub).post(url, {"user_id": str(self.m_a2.id)}, format="json").status_code, 400)
        self.assertEqual(self.client_for(sub).get(url).json()[0]["present"], True)

        e = Enrollment.objects.get(course=c, user=self.m_a1)
        r = self.client_for(self.teacher).post(f"/api/courses/{c.id}/enrollments/{e.id}/", {"action": "complete"}, format="json")
        code = r.json()["certificate"]
        self.assertTrue(code)
        public = self.client.get(f"/api/certificates/{code}/").json()
        self.assertEqual(public["course"], c.title)
        self.assertEqual(self.client_for(self.m_a1).get("/api/me/certificates/").json()[0]["code"], code)


class DiscussionTests(LearningFixture):
    def test_class_thread_for_learners_only(self):
        c = self.course()
        body = {"feed_type": "course", "feed_id": str(c.id), "text": "Question about chapter 2"}
        self.assertEqual(self.client_for(self.m_a1).post("/api/posts/", body, format="json").status_code, 403)
        self.enroll(self.m_a1, c)
        self.assertEqual(self.client_for(self.m_a1).post("/api/posts/", body, format="json").status_code, 201)
        feed = f"/api/posts/?feed_type=course&feed_id={c.id}"
        self.assertEqual(len(self.client_for(self.teacher).get(feed).json()["results"]), 1)
        self.assertEqual(self.client_for(self.m_a2).get(feed).status_code, 403)

    def test_class_comment_replies_and_likes(self):
        c = self.course()
        self.enroll(self.m_a1, c)
        pid = self.client_for(self.m_a1).post("/api/posts/", {"feed_type": "course", "feed_id": str(c.id), "text": "Chapter 2?"}, format="json").json()["id"]
        top = self.client_for(self.teacher).post(f"/api/posts/{pid}/comments/", {"text": "Read verse 3"}, format="json").json()["id"]
        reply = self.client_for(self.m_a1).post(f"/api/posts/{pid}/comments/", {"text": "Thanks!", "parent": top}, format="json")
        self.assertEqual((reply.status_code, reply.json()["parent"]), (201, top))
        self.assertEqual(self.client_for(self.m_a1).put(f"/api/comments/{top}/like/").status_code, 204)
        rows = {r["id"]: r for r in self.client_for(self.teacher).get(f"/api/posts/{pid}/comments/").json()["results"]}
        self.assertEqual((rows[top]["like_count"], len(rows)), (1, 2))
        # someone outside the class can't like or reply
        self.assertEqual(self.client_for(self.m_a2).put(f"/api/comments/{top}/like/").status_code, 404)
        self.assertEqual(self.client_for(self.m_a2).post(f"/api/posts/{pid}/comments/", {"text": "hi", "parent": top}, format="json").status_code, 404)


class AssignmentTests(LearningFixture):
    def setUp(self):
        super().setUp()
        self.c = self.course()
        self.enroll(self.m_a1, self.c)

    def add(self, **kw):
        data = dict(title="Reflection", instructions="Write one page.", points=20, is_published=True,
                    due_at=(timezone.now() + timedelta(days=2)).isoformat())
        data.update(kw)
        r = self.client_for(self.teacher).post(f"/api/courses/{self.c.id}/assignments/", data, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()["id"]

    def test_only_managers_add_and_learners_see_published(self):
        r = self.client_for(self.m_a1).post(f"/api/courses/{self.c.id}/assignments/", {"title": "x"}, format="json")
        self.assertEqual(r.status_code, 403)
        self.add()
        draft = self.add(title="Draft", is_published=False)
        titles = [a["title"] for a in self.client_for(self.m_a1).get(f"/api/courses/{self.c.id}/assignments/").json()]
        self.assertEqual(titles, ["Reflection"])
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/assignments/{draft}/").status_code, 403)
        # publishing a draft tells enrolled learners
        before = Notification.objects.filter(user=self.m_a1, type="class").count()
        self.client_for(self.teacher).patch(f"/api/assignments/{draft}/", {"is_published": True}, format="json")
        self.assertEqual(Notification.objects.filter(user=self.m_a1, type="class").count(), before + 1)

    def test_submit_resubmit_grade_lock_and_late(self):
        aid = self.add()
        url = f"/api/assignments/{aid}/submit/"
        self.assertEqual(self.client_for(self.m_a2).post(url, {"text": "hi"}, format="json").status_code, 400)  # not enrolled
        self.assertEqual(self.client_for(self.m_a1).post(url, {"text": " "}, format="json").status_code, 400)
        self.assertEqual(self.client_for(self.m_a1).post(url, {"link": "javascript:alert(1)"}, format="json").status_code, 400)
        self.client_for(self.m_a1).post(url, {"text": "first"}, format="json")
        r = self.client_for(self.m_a1).post(url, {"text": "second", "link": "https://docs.example/x"}, format="json")
        self.assertEqual(r.status_code, 201)
        sub = Submission.objects.get()
        self.assertEqual((sub.text, sub.late), ("second", False))

        grade = f"/api/assignments/{aid}/submissions/{sub.id}/"
        self.assertEqual(self.client_for(self.m_a1).post(grade, {"score": 20}, format="json").status_code, 404)
        self.assertEqual(self.client_for(self.teacher).post(grade, {"score": 21}, format="json").status_code, 400)
        r = self.client_for(self.teacher).post(grade, {"score": 18, "feedback": "Good work"}, format="json")
        self.assertEqual(r.json()["score"], 18)
        self.assertTrue(Notification.objects.filter(user=self.m_a1, title="Graded: Reflection").exists())
        self.assertEqual(self.client_for(self.m_a1).post(url, {"text": "third"}, format="json").status_code, 400)  # locked
        mine = self.client_for(self.m_a1).get(f"/api/assignments/{aid}/").json()["my_submission"]
        self.assertEqual((mine["score"], mine["feedback"]), (18, "Good work"))

        late = self.add(title="Past", due_at=(timezone.now() - timedelta(hours=1)).isoformat())
        self.client_for(self.m_a1).post(f"/api/assignments/{late}/submit/", {"text": "sorry"}, format="json")
        self.assertTrue(Submission.objects.get(assignment_id=late).late)

    def test_gradebook_todo_and_privacy(self):
        aid = self.add()
        self.add(title="Second")
        todo = self.client_for(self.m_a1).get("/api/learning/todo/").json()
        self.assertEqual(len(todo["due"]), 2)
        self.client_for(self.m_a1).post(f"/api/assignments/{aid}/submit/", {"text": "done"}, format="json")
        self.assertEqual([d["title"] for d in self.client_for(self.m_a1).get("/api/learning/todo/").json()["due"]], ["Second"])
        self.assertEqual(self.client_for(self.teacher).get("/api/learning/todo/").json()["to_grade"][0]["waiting"], 1)
        # learners never see others' work
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/assignments/{aid}/submissions/").status_code, 404)
        rows = self.client_for(self.teacher).get(f"/api/assignments/{aid}/submissions/").json()
        self.assertEqual(rows[0]["submission"]["text"], "done")
        book = self.client_for(self.teacher).get(f"/api/courses/{self.c.id}/learner-progress/").json()
        self.assertEqual([a["submitted"] for a in book[0]["assignments"]], [True, False])
        p = self.client_for(self.m_a1).get(f"/api/courses/{self.c.id}/progress/").json()
        self.assertEqual((p["assignments_done"], p["assignments_total"]), (1, 2))

    def test_export_and_delete(self):
        from accounts.deletion import delete_account
        from accounts.export import export_data

        aid = self.add()
        self.client_for(self.m_a1).post(f"/api/assignments/{aid}/submit/", {"text": "my essay"}, format="json")
        self.assertEqual(export_data(self.m_a1)["assignment_submissions"][0]["text"], "my essay")
        delete_account(self.m_a1)
        self.assertFalse(Submission.objects.exists())


def office_file(name, part):
    import io
    import zipfile

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr(part, "<x/>")
    return SimpleUploadedFile(name, buf.getvalue())


class HandInFileRubricCalendarTests(LearningFixture):
    def setUp(self):
        super().setUp()
        self.private = tempfile.mkdtemp()
        patcher = override_settings(PRIVATE_MEDIA_ROOT=self.private)
        patcher.enable()
        self.addCleanup(patcher.disable)
        self.c = self.course()
        self.enroll(self.m_a1, self.c)
        self.enroll(self.m_a2, self.c)

    def add(self, **kw):
        data = dict(title="Essay", points=10, is_published=True, due_at=(timezone.now() + timedelta(days=3)).isoformat())
        data.update(kw)
        r = self.client_for(self.teacher).post(f"/api/courses/{self.c.id}/assignments/", data, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()

    def submit(self, user, aid, **data):
        return self.client_for(user).post(f"/api/assignments/{aid}/submit/", data, format="multipart")

    def test_file_types_checked_by_content(self):
        aid = self.add()["id"]
        bad = [SimpleUploadedFile("virus.pdf", b"MZ\x90\x00 not a pdf"),
               SimpleUploadedFile("fake.docx", b"PK\x03\x04 broken zip"),
               office_file("macro.docx", "random/other.xml")]
        for f in bad:
            self.assertEqual(self.submit(self.m_a1, aid, file=f).status_code, 400, f.name)
        r = self.submit(self.m_a1, aid, file=office_file("My essay.docx", "word/document.xml"))
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["file_name"], "My essay.docx")
        self.assertNotIn("file", r.json())  # the storage path is never sent
        sub = Submission.objects.get()
        self.assertTrue(sub.file.path.startswith(os.path.abspath(self.private)))

    def test_download_only_for_learner_and_managers_and_files_cleaned_up(self):
        aid = self.add()["id"]
        self.submit(self.m_a1, aid, file=SimpleUploadedFile("work.pdf", b"%PDF-1.4 hello"))
        sub = Submission.objects.get()
        url = f"/api/assignments/{aid}/submissions/{sub.id}/file/"
        r = self.client_for(self.m_a1).get(url)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(b"".join(r.streaming_content), b"%PDF-1.4 hello")
        self.assertIn("attachment", r["Content-Disposition"])
        self.assertEqual(r["X-Content-Type-Options"], "nosniff")
        r.close()
        r = self.client_for(self.teacher).get(url)
        self.assertEqual(r.status_code, 200)
        r.close()
        self.assertEqual(self.client_for(self.m_a2).get(url).status_code, 403)
        # replacing the file deletes the old one; removing it leaves text-only work
        old = sub.file.path
        with self.captureOnCommitCallbacks(execute=True):
            self.submit(self.m_a1, aid, file=SimpleUploadedFile("v2.pdf", b"%PDF-1.4 v2"))
        self.assertFalse(os.path.exists(old))
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.submit(self.m_a1, aid, remove_file="1").status_code, 400)  # nothing left to hand in
        path = Submission.objects.get().file.path
        with self.captureOnCommitCallbacks(execute=True):
            self.client_for(self.teacher).delete(f"/api/assignments/{aid}/")
        self.assertFalse(os.path.exists(path))

    def test_account_deletion_removes_file(self):
        from accounts.deletion import delete_account

        aid = self.add()["id"]
        self.submit(self.m_a1, aid, file=SimpleUploadedFile("work.pdf", b"%PDF-1.4 x"))
        path = Submission.objects.get().file.path
        with self.captureOnCommitCallbacks(execute=True):
            delete_account(self.m_a1)
        self.assertFalse(os.path.exists(path))

    def test_rubric_sets_total_grades_by_row_and_locks(self):
        rubric = [{"criterion": "Uses scriptures", "points": 6}, {"criterion": "Clear writing", "points": 4}]
        a = self.add(points=99, rubric=rubric)
        self.assertEqual(a["points"], 10)
        bad = self.client_for(self.teacher).post(f"/api/courses/{self.c.id}/assignments/", {"title": "x", "rubric": [{"criterion": "", "points": 3}]}, format="json")
        self.assertEqual(bad.status_code, 400)
        self.submit(self.m_a1, a["id"], text="my answer")
        sub = Submission.objects.get()
        grade = f"/api/assignments/{a['id']}/submissions/{sub.id}/"
        self.assertEqual(self.client_for(self.teacher).post(grade, {"rubric_scores": [7, 4]}, format="json").status_code, 400)
        self.assertEqual(self.client_for(self.teacher).post(grade, {"rubric_scores": [5]}, format="json").status_code, 400)
        r = self.client_for(self.teacher).post(grade, {"rubric_scores": [5, 3], "feedback": "Nice"}, format="json")
        self.assertEqual((r.json()["score"], r.json()["rubric_scores"]), (8, [5, 3]))
        change = self.client_for(self.teacher).patch(f"/api/assignments/{a['id']}/", {"rubric": [{"criterion": "Other", "points": 10}]}, format="json")
        self.assertEqual(change.status_code, 400)

    def test_calendar_shows_my_sessions_and_due_dates(self):
        a = self.add(title="Due soon")
        self.add(title="Hidden draft", is_published=False)
        when = timezone.now() + timedelta(days=1)
        self.client_for(self.teacher).post(f"/api/courses/{self.c.id}/sessions/", {"starts_at": when.isoformat()}, format="json")
        rows = self.client_for(self.m_a1).get("/api/learning/calendar/").json()
        self.assertEqual([(r["kind"], r["title"]) for r in rows], [("session", "Class"), ("assignment", a["title"])])
        teacher_rows = self.client_for(self.teacher).get("/api/learning/calendar/").json()
        self.assertEqual(len(teacher_rows), 3)  # managers also see drafts
        self.assertTrue(teacher_rows[0]["teaching"])
        outsider = self.member("+233240000059", self.a1)
        self.assertEqual(self.client_for(outsider).get("/api/learning/calendar/").json(), [])
        self.assertEqual(self.client_for(self.m_a1).get(f"/api/learning/calendar/?start={(timezone.localdate() + timedelta(days=10)).isoformat()}").json(), [])
