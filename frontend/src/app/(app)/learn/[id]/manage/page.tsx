"use client";

import { ChevronLeft, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";

import { HandInFile } from "@/components/AssignmentParts";
import { CourseForm, TeacherPicker } from "@/components/CourseForm";
import { Avatar, Button, Card, Chip, ErrorState, Field, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { eventWhen, fromLocalInput, timeAgo, toLocalInput } from "@/lib/format";
import { dueLabel } from "@/lib/learning";
import type { Assignment, ClassSession, Course, EnrollmentRow, LearnerProgressRow, Lesson, Person, Quiz, QuizQuestion, RubricRow, Submission } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const TABS = ["Details", "Lessons", "Sessions", "Learners", "Quizzes", "Assignments"] as const;
type Tab = (typeof TABS)[number];
const msg = (e: unknown) => (e instanceof ApiError ? e.message : "That didn't work.");

export default function ManageCoursePage() {
  const { id } = useParams<{ id: string }>();
  const course = useLoad<Course>(`course-${id}`, () => api(`/api/courses/${id}/`));
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => (TABS as readonly string[]).includes(params.get("tab") ?? "") ? (params.get("tab") as Tab) : "Details");

  if (course.loading && !course.data) return <Spinner />;
  if (course.error) return <ErrorState error={course.error} onRetry={course.reload} />;
  const c = course.data!;
  if (!c.can_manage) return <Notice tone="warn">Only the teacher and leaders can manage this class.</Notice>;

  return (
    <div className="space-y-4">
      <Link href={`/learn/${id}`} className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> {c.title}
      </Link>
      <PageTitle>Manage class</PageTitle>
      <div className="-mx-4 flex gap-2 no-scrollbar overflow-x-auto px-4 pb-1" role="tablist" aria-label="Sections">
        {TABS.map((t) => <Chip key={t} active={tab === t} onClick={() => setTab(t)}>{t}</Chip>)}
      </div>
      {tab === "Details" && <CourseForm course={c} onSaved={course.reload} />}
      {tab === "Lessons" && <Lessons courseId={id} />}
      {tab === "Sessions" && <Sessions course={c} />}
      {tab === "Learners" && <Learners courseId={id} />}
      {tab === "Quizzes" && <Quizzes courseId={id} />}
      {tab === "Assignments" && <Assignments courseId={id} openGrade={params.get("grade") ?? undefined} />}
    </div>
  );
}

// ---------- Lessons ----------

function Lessons({ courseId }: { courseId: string }) {
  const list = useLoad<Lesson[]>(`m-lessons-${courseId}`, () => api(`/api/courses/${courseId}/lessons/`));
  const [editing, setEditing] = useState<Lesson | "new" | null>(null);
  if (list.loading && !list.data) return <Spinner />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;
  const lessons = list.data!;
  const done = () => { setEditing(null); list.reload(); };

  return (
    <div className="space-y-3">
      {editing ? (
        <LessonEditor courseId={courseId} lesson={editing === "new" ? undefined : editing} nextOrder={lessons.length} onDone={done} />
      ) : (
        <Button variant="navy" onClick={() => setEditing("new")}><Plus className="size-4" aria-hidden /> Add lesson</Button>
      )}
      <ul className="space-y-2">
        {lessons.map((l) => (
          <li key={l.id}>
            <button type="button" onClick={() => setEditing(l)} className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-left hover:ring-2 hover:ring-navy/10">
              <span className="text-sm text-slate">{l.order + 1}.</span>
              <span className="font-semibold">{l.title}</span>
              {l.scriptures && <span className="truncate text-sm text-slate">· {l.scriptures}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LessonEditor({ courseId, lesson, nextOrder, onDone }: { courseId: string; lesson?: Lesson; nextOrder: number; onDone: () => void }) {
  const [f, setF] = useState({ title: lesson?.title ?? "", scriptures: lesson?.scriptures ?? "", content: lesson?.content ?? "", order: lesson?.order ?? nextOrder });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      onDone();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => (lesson ? api(`/api/lessons/${lesson.id}/`, { method: "PATCH", body: f }) : api(`/api/courses/${courseId}/lessons/`, { body: f })));
  };

  return (
    <Card as="section">
      <form onSubmit={save} className="space-y-3">
        <Field label="Lesson title">{(id) => <input id={id} required maxLength={120} className={inputClass} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Scriptures (optional)">{(id) => <input id={id} className={inputClass} value={f.scriptures} onChange={(e) => setF({ ...f, scriptures: e.target.value })} placeholder="e.g. 1 Nephi 1–3" />}</Field>
        <Field label="Lesson notes" hint="Learners can read these without data once opened.">
          {(id, desc) => <textarea id={id} aria-describedby={desc} rows={8} className={`${inputClass} py-3`} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} />}
        </Field>
        <Field label="Position">{(id) => <input id={id} type="number" min={1} className={inputClass} value={f.order + 1} onChange={(e) => setF({ ...f, order: Math.max(0, Number(e.target.value) - 1) })} />}</Field>
        {error && <Notice tone="warn">{error}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={busy}>Save lesson</Button>
          <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
          {lesson && (
            <Button type="button" variant="danger" disabled={busy} onClick={() => confirm(`Delete "${lesson.title}"?`) && run(() => api(`/api/lessons/${lesson.id}/`, { method: "DELETE" }))}>
              <Trash2 className="size-4" aria-hidden /> Delete
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

// ---------- Sessions, rota and attendance ----------

function Sessions({ course }: { course: Course }) {
  const list = useLoad<ClassSession[]>(`m-sessions-${course.id}`, () => api(`/api/courses/${course.id}/sessions/`));
  const lessons = useLoad<Lesson[]>(`m-lessons-${course.id}`, () => api(`/api/courses/${course.id}/lessons/`));
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string>();
  if (list.loading && !list.data) return <Spinner />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;

  return (
    <div className="space-y-3" id="sessions">
      {adding ? (
        <SessionForm course={course} lessons={lessons.data ?? []} onDone={() => { setAdding(false); list.reload(); }} />
      ) : (
        <Button variant="navy" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden /> Add session</Button>
      )}
      {!list.data!.length && <p className="text-slate">No sessions planned yet. Each session can have its own teacher (the rota).</p>}
      <ul className="space-y-2">
        {list.data!.map((s) => (
          <Card as="li" key={s.id} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{eventWhen(s.starts_at)}</p>
                <p className="text-sm text-slate">{[s.lesson_title, s.teacher_name ? `Teacher: ${s.teacher_name}` : "No teacher yet", s.note].filter(Boolean).join(" · ")}</p>
              </div>
              <Button variant="ghost" onClick={() => setOpen(open === s.id ? undefined : s.id)}>
                {open === s.id ? "Close" : `Attendance${s.attended ? ` (${s.attended})` : ""}`}
              </Button>
            </div>
            {open === s.id && <Attendance sessionId={s.id} onChange={list.reload} />}
          </Card>
        ))}
      </ul>
    </div>
  );
}

function SessionForm({ course, lessons, onDone }: { course: Course; lessons: Lesson[]; onDone: () => void }) {
  const [f, setF] = useState({ starts_at: "", lesson: "", note: "" });
  const [teacher, setTeacher] = useState<Person | null>(course.teacher ? { id: course.teacher, display_name: course.teacher_name ?? "", photo: null } : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/courses/${course.id}/sessions/`, { body: { starts_at: fromLocalInput(f.starts_at), lesson: f.lesson || null, note: f.note, teacher: teacher?.id ?? null } });
      onDone();
    } catch (err) {
      setError(msg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section">
      <form onSubmit={save} className="space-y-3">
        <Field label="Date and time (Ghana time)">{(id) => <input id={id} type="datetime-local" required className={inputClass} value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} />}</Field>
        <Field label="Lesson (optional)">
          {(id) => (
            <select id={id} className={inputClass} value={f.lesson} onChange={(e) => setF({ ...f, lesson: e.target.value })}>
              <option value="">—</option>
              {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
          )}
        </Field>
        <TeacherPicker place={course.gathering_place} value={teacher} onChange={setTeacher} />
        <Field label="Note (optional)">{(id) => <input id={id} maxLength={200} className={inputClass} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Bring your scriptures" />}</Field>
        {error && <Notice tone="warn">{error}</Notice>}
        <div className="flex gap-2">
          <Button type="submit" busy={busy}>Add session</Button>
          <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}

function Attendance({ sessionId, onChange }: { sessionId: string; onChange: () => void }) {
  const list = useLoad<(Person & { present: boolean })[]>(`att-${sessionId}`, () => api(`/api/class-sessions/${sessionId}/attendance/`));
  const [error, setError] = useState<string>();
  if (list.loading && !list.data) return <Spinner />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;
  if (!list.data!.length) return <p className="text-sm text-slate">No one is enrolled yet.</p>;

  async function mark(userId: string) {
    setError(undefined);
    try {
      await api(`/api/class-sessions/${sessionId}/attendance/`, { body: { user_id: userId } });
      list.reload();
      onChange();
    } catch (e) {
      setError(msg(e));
    }
  }

  return (
    <div className="space-y-2">
      <ul className="divide-y divide-line">
        {list.data!.map((p) => (
          <li key={p.id} className="flex min-h-12 items-center gap-3">
            <Avatar name={p.display_name} photo={p.photo} size={32} />
            <span className="flex-1">{p.display_name}</span>
            {p.present ? <span className="text-sm font-semibold text-emerald-300">Present</span> : <Button variant="ghost" onClick={() => mark(p.id)}>Mark present</Button>}
          </li>
        ))}
      </ul>
      {error && <Notice tone="warn">{error}</Notice>}
    </div>
  );
}

// ---------- Learners ----------

function Learners({ courseId }: { courseId: string }) {
  const list = useLoad<EnrollmentRow[]>(`m-enrollments-${courseId}`, () => api(`/api/courses/${courseId}/enrollments/`));
  const [error, setError] = useState<string>();
  if (list.loading && !list.data) return <Spinner />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;

  async function act(e: EnrollmentRow, action: "approve" | "reject" | "complete") {
    if (action === "complete" && !confirm(`Mark ${e.user.display_name} as finished and issue a certificate?`)) return;
    setError(undefined);
    try {
      await api(`/api/courses/${courseId}/enrollments/${e.id}/`, { body: { action } });
      list.reload();
    } catch (err) {
      setError(msg(err));
    }
  }

  return (
    <div className="space-y-5">
      <LearningProgress courseId={courseId} />
      <section aria-labelledby="enrollment-requests" className="space-y-2">
      <h2 id="enrollment-requests" className="font-display text-lg font-bold">Enrollment</h2>
      {error && <Notice tone="warn">{error}</Notice>}
      {!list.data!.length && <p className="text-slate">No one has joined yet.</p>}
      <ul className="space-y-2">
        {list.data!.map((e) => (
          <Card as="li" key={e.id} className="flex flex-wrap items-center gap-3">
            <Avatar name={e.user.display_name} photo={e.user.photo} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{e.user.display_name}</p>
              <p className="text-sm capitalize text-slate">{e.status}{e.certificate && ` · certificate ${e.certificate}`}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {e.status === "pending" && (
                <>
                  <Button onClick={() => act(e, "approve")}>Approve</Button>
                  <Button variant="ghost" onClick={() => act(e, "reject")}>Decline</Button>
                </>
              )}
              {e.status === "enrolled" && <Button variant="navy" onClick={() => act(e, "complete")}>Mark finished</Button>}
            </div>
          </Card>
        ))}
      </ul>
      </section>
    </div>
  );
}

function LearningProgress({ courseId }: { courseId: string }) {
  const report = useLoad<LearnerProgressRow[]>(`m-progress-${courseId}`, () => api(`/api/courses/${courseId}/learner-progress/`));
  if (report.loading && !report.data) return <section aria-label="Learner progress"><Spinner /></section>;
  if (report.error) return <section aria-label="Learner progress"><ErrorState error={report.error} onRetry={report.reload} /></section>;
  const learners = report.data ?? [];
  return (
    <section aria-labelledby="learner-progress" className="space-y-2">
      <h2 id="learner-progress" className="font-display text-lg font-bold">Learning progress</h2>
      {!learners.length ? <p className="text-slate">Progress will appear when learners join the class.</p> : (
        <ul className="space-y-2">
          {learners.map((learner) => {
            const passed = learner.quizzes.filter((quiz) => quiz.passed).length;
            return <Card as="li" key={learner.user.id} className="space-y-3">
              <div className="flex items-center gap-3">
                <Avatar name={learner.user.display_name} photo={learner.user.photo} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{learner.user.display_name}</p>
                  <p className="text-sm capitalize text-slate">{learner.status}</p>
                </div>
              </div>
              <ProgressBar label="Lessons read" done={learner.lessons_done} total={learner.lessons_total} />
              {!!learner.assignments.length && <div className="space-y-1">
                <p className="text-sm font-semibold">
                  Assignments: {learner.assignments.filter((a) => a.submitted).length} of {learner.assignments.length} handed in
                  {learner.assignments.some((a) => a.score !== null) && ` · ${learner.assignments.reduce((t, a) => t + (a.score ?? 0), 0)} / ${learner.assignments.filter((a) => a.score !== null).reduce((t, a) => t + a.points, 0)} points`}
                </p>
                <ul className="space-y-1">
                  {learner.assignments.map((a) => (
                    <li key={a.id} className="flex flex-wrap justify-between gap-x-3 text-sm">
                      <span>{a.title}</span>
                      <span className="text-slate">{a.score !== null ? `${a.score} / ${a.points}` : a.submitted ? "To grade" : "Not handed in"}{a.late && " · late"}</span>
                    </li>
                  ))}
                </ul>
              </div>}
              {!!learner.quizzes.length && <div className="space-y-1">
                <p className="text-sm font-semibold">Quizzes passed: {passed} of {learner.quizzes.length}</p>
                <ul className="space-y-1">
                  {learner.quizzes.map((quiz) => (
                    <li key={quiz.id} className="flex flex-wrap justify-between gap-x-3 text-sm">
                      <span>{quiz.title}</span>
                      <span className="text-slate">{quiz.passed ? "Passed" : quiz.latest_score === null ? "Not attempted" : "Keep practicing"}{quiz.latest_score !== null && ` · Latest ${quiz.latest_score}% · Best ${quiz.best_score}%`}</span>
                    </li>
                  ))}
                </ul>
              </div>}
            </Card>;
          })}
        </ul>
      )}
    </section>
  );
}

function ProgressBar({ label, done, total }: { label: string; done: number; total: number }) {
  const percent = total ? Math.round(100 * done / total) : 0;
  return <div>
    <div className="flex justify-between gap-3 text-sm"><span>{label}</span><span>{done} of {total}</span></div>
    <div className="mt-1 h-2 overflow-hidden rounded-full bg-mist" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full bg-orange" style={{ width: `${percent}%` }} />
    </div>
  </div>;
}

// ---------- Quizzes ----------

function Quizzes({ courseId }: { courseId: string }) {
  const list = useLoad<Quiz[]>(`m-quizzes-${courseId}`, () => api(`/api/courses/${courseId}/quizzes/`));
  const [editing, setEditing] = useState<Quiz | "new" | null>(null);
  if (list.loading && !list.data) return <Spinner />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;
  const done = () => { setEditing(null); list.reload(); };

  return (
    <div className="space-y-3">
      {editing ? (
        <QuizBuilder courseId={courseId} quiz={editing === "new" ? undefined : editing} onDone={done} />
      ) : (
        <Button variant="navy" onClick={() => setEditing("new")}><Plus className="size-4" aria-hidden /> New quiz</Button>
      )}
      <ul className="space-y-2">
        {list.data!.map((q) => (
          <li key={q.id}>
            <button type="button" onClick={() => setEditing(q)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 text-left hover:ring-2 hover:ring-navy/10">
              <span className="font-semibold">{q.title}</span>
              <span className="text-sm text-slate">{q.questions.length} questions · {q.is_published ? "published" : "draft"}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const blankQuestion = (): QuizQuestion => ({ text: "", choices: ["", ""], answer: 0 });

function QuizBuilder({ courseId, quiz, onDone }: { courseId: string; quiz?: Quiz; onDone: () => void }) {
  const [title, setTitle] = useState(quiz?.title ?? "");
  const [passMark, setPassMark] = useState(quiz?.pass_mark ?? 70);
  const [published, setPublished] = useState(quiz?.is_published ?? false);
  const [questions, setQuestions] = useState<QuizQuestion[]>(quiz?.questions.length ? quiz.questions : [blankQuestion()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const setQ = (i: number, q: Partial<QuizQuestion>) => setQuestions(questions.map((x, j) => (j === i ? { ...x, ...q } : x)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const body = { title, pass_mark: passMark, is_published: published, questions: questions.map(({ text, choices, answer }) => ({ text, choices, answer })) };
    try {
      await (quiz ? api(`/api/quizzes/${quiz.id}/`, { method: "PATCH", body }) : api(`/api/courses/${courseId}/quizzes/`, { body }));
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("questions") ?? err.message) : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section">
      <form onSubmit={save} className="space-y-4">
        <Field label="Quiz title">{(id) => <input id={id} required maxLength={120} className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label="Pass mark (%)">{(id) => <input id={id} type="number" min={1} max={100} className={inputClass} value={passMark} onChange={(e) => setPassMark(Number(e.target.value))} />}</Field>
        {questions.map((q, i) => (
          <fieldset key={i} className="space-y-2 rounded-2xl bg-mist p-3">
            <legend className="sr-only">Question {i + 1}</legend>
            <Field label={`Question ${i + 1}`}>{(id) => <input id={id} required maxLength={500} className={inputClass} value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} />}</Field>
            <p className="text-sm text-slate">Options. Tick the right one.</p>
            {q.choices.map((c, j) => (
              <div key={j} className="flex items-center gap-2">
                <input type="radio" name={`answer-${i}`} aria-label={`Option ${j + 1} is right`} className="size-5 accent-orange" checked={q.answer === j} onChange={() => setQ(i, { answer: j })} />
                <input aria-label={`Option ${j + 1}`} required className={inputClass} value={c} onChange={(e) => setQ(i, { choices: q.choices.map((x, k) => (k === j ? e.target.value : x)) })} />
                {q.choices.length > 2 && (
                  <button type="button" aria-label={`Remove option ${j + 1}`} className="grid size-11 shrink-0 place-items-center text-slate"
                    onClick={() => setQ(i, { choices: q.choices.filter((_, k) => k !== j), answer: q.answer && q.answer >= j ? Math.max(0, q.answer - 1) : q.answer })}>
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {q.choices.length < 6 && <Button type="button" variant="ghost" onClick={() => setQ(i, { choices: [...q.choices, ""] })}>Add option</Button>}
              {questions.length > 1 && <Button type="button" variant="ghost" onClick={() => setQuestions(questions.filter((_, j) => j !== i))}>Remove question</Button>}
            </div>
          </fieldset>
        ))}
        <Button type="button" variant="ghost" onClick={() => setQuestions([...questions, blankQuestion()])}><Plus className="size-4" aria-hidden /> Add question</Button>
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 size-5 accent-orange" checked={published} onChange={(e) => setPublished(e.target.checked)} />
          <span>Published (learners can take it)</span>
        </label>
        {error && <Notice tone="warn">{error}</Notice>}
        <div className="flex gap-2">
          <Button type="submit" busy={busy}>Save quiz</Button>
          <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}

// ---------- Assignments and grading ----------

function Assignments({ courseId, openGrade }: { courseId: string; openGrade?: string }) {
  const list = useLoad<Assignment[]>(`m-assignments-${courseId}`, () => api(`/api/courses/${courseId}/assignments/`));
  const lessons = useLoad<Lesson[]>(`m-lessons-${courseId}`, () => api(`/api/courses/${courseId}/lessons/`));
  const [editing, setEditing] = useState<Assignment | "new" | null>(null);
  const [grading, setGrading] = useState<string | undefined>(openGrade);
  if (list.loading && !list.data) return <Spinner />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;
  const done = () => { setEditing(null); list.reload(); };

  return (
    <div className="space-y-3">
      {editing ? (
        <AssignmentEditor courseId={courseId} assignment={editing === "new" ? undefined : editing} lessons={lessons.data ?? []} onDone={done} />
      ) : (
        <Button variant="navy" onClick={() => setEditing("new")}><Plus className="size-4" aria-hidden /> New assignment</Button>
      )}
      {!list.data!.length && <p className="text-slate">No assignments yet. Learners hand in written work or a link, and you grade it with points and feedback.</p>}
      <ul className="space-y-2">
        {list.data!.map((a) => (
          <Card as="li" key={a.id} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{a.title}</p>
                <p className="text-sm text-slate">{dueLabel(a.due_at)} · {a.points} points · {a.is_published ? `${a.submitted_count} handed in` : "draft"}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => setEditing(a)}>Edit</Button>
                <Button variant={a.ungraded_count ? "primary" : "ghost"} onClick={() => setGrading(grading === a.id ? undefined : a.id)}>
                  {grading === a.id ? "Close" : `Grade${a.ungraded_count ? ` (${a.ungraded_count})` : ""}`}
                </Button>
              </div>
            </div>
            {grading === a.id && <Grader assignment={a} onChange={list.reload} />}
          </Card>
        ))}
      </ul>
    </div>
  );
}

function AssignmentEditor({ courseId, assignment, lessons, onDone }: { courseId: string; assignment?: Assignment; lessons: Lesson[]; onDone: () => void }) {
  const [f, setF] = useState({
    title: assignment?.title ?? "", instructions: assignment?.instructions ?? "", due_at: toLocalInput(assignment?.due_at ?? null),
    points: assignment?.points ?? 10, lesson: assignment?.lesson ?? "", is_published: assignment?.is_published ?? false,
  });
  const [rubric, setRubric] = useState<RubricRow[]>(assignment?.rubric ?? []);
  const setRow = (i: number, row: Partial<RubricRow>) => setRubric(rubric.map((r, j) => (j === i ? { ...r, ...row } : r)));
  const rubricTotal = rubric.reduce((t, r) => t + (r.points || 0), 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      onDone();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...f, due_at: fromLocalInput(f.due_at), lesson: f.lesson || null, rubric };
    run(() => (assignment ? api(`/api/assignments/${assignment.id}/`, { method: "PATCH", body }) : api(`/api/courses/${courseId}/assignments/`, { body })));
  };

  return (
    <Card as="section">
      <form onSubmit={save} className="space-y-3">
        <Field label="Assignment title">{(id) => <input id={id} required maxLength={120} className={inputClass} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Instructions">
          {(id) => <textarea id={id} rows={6} className={`${inputClass} py-3`} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} placeholder="What should learners do and hand in?" />}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Due (Ghana time, optional)">{(id) => <input id={id} type="datetime-local" className={inputClass} value={f.due_at} onChange={(e) => setF({ ...f, due_at: e.target.value })} />}</Field>
          {rubric.length ? (
            <div><p className="text-sm font-semibold">Points</p><p className="flex min-h-11 items-center text-slate">{rubricTotal} (from the rubric)</p></div>
          ) : (
            <Field label="Points">{(id) => <input id={id} type="number" min={1} max={1000} required className={inputClass} value={f.points} onChange={(e) => setF({ ...f, points: Number(e.target.value) })} />}</Field>
          )}
        </div>
        <fieldset className="space-y-2 rounded-2xl bg-mist p-3">
          <legend className="sr-only">Rubric</legend>
          <p className="font-semibold">Rubric (optional)</p>
          <p className="text-sm text-slate">What you grade on. Learners see it before they hand in, and you score each row.</p>
          {rubric.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <input aria-label={`Rubric row ${i + 1}`} required maxLength={200} className={inputClass} value={r.criterion} placeholder="e.g. Uses scriptures"
                  onChange={(e) => setRow(i, { criterion: e.target.value })} />
              </div>
              <div className="w-20 shrink-0">
                <input aria-label={`Points for row ${i + 1}`} type="number" required min={1} max={1000} inputMode="numeric" className={inputClass} value={r.points}
                  onChange={(e) => setRow(i, { points: Number(e.target.value) })} />
              </div>
              <button type="button" aria-label={`Remove rubric row ${i + 1}`} className="grid size-11 shrink-0 place-items-center text-slate" onClick={() => setRubric(rubric.filter((_, j) => j !== i))}>
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>
          ))}
          {rubric.length < 20 && <Button type="button" variant="ghost" onClick={() => setRubric([...rubric, { criterion: "", points: 5 }])}><Plus className="size-4" aria-hidden /> Add rubric row</Button>}
        </fieldset>
        <Field label="Lesson (optional)">
          {(id) => (
            <select id={id} className={inputClass} value={f.lesson} onChange={(e) => setF({ ...f, lesson: e.target.value })}>
              <option value="">—</option>
              {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
          )}
        </Field>
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 size-5 accent-orange" checked={f.is_published} onChange={(e) => setF({ ...f, is_published: e.target.checked })} />
          <span>Published (learners see it and get a notification)</span>
        </label>
        {error && <Notice tone="warn">{error}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={busy}>Save assignment</Button>
          <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
          {assignment && (
            <Button type="button" variant="danger" disabled={busy}
              onClick={() => confirm(`Delete "${assignment.title}" and all work handed in for it?`) && run(() => api(`/api/assignments/${assignment.id}/`, { method: "DELETE" }))}>
              <Trash2 className="size-4" aria-hidden /> Delete
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

type SubmissionRow = { user: Person; submission: Submission | null };

function Grader({ assignment, onChange }: { assignment: Assignment; onChange: () => void }) {
  const list = useLoad<SubmissionRow[]>(`grade-${assignment.id}`, () => api(`/api/assignments/${assignment.id}/submissions/`));
  if (list.loading && !list.data) return <Spinner />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;
  if (!list.data!.length) return <p className="text-sm text-slate">No one is enrolled yet.</p>;
  const rows = [...list.data!].sort((a, b) => Number(!!a.submission?.graded_at) - Number(!!b.submission?.graded_at) || Number(!b.submission) - Number(!a.submission));

  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.user.id} className="space-y-2 py-3">
          <div className="flex items-center gap-3">
            <Avatar name={r.user.display_name} photo={r.user.photo} size={32} />
            <span className="min-w-0 flex-1 truncate font-semibold">{r.user.display_name}</span>
            <span className="text-sm text-slate">
              {!r.submission ? "Not handed in" : r.submission.graded_at ? `${r.submission.score} / ${assignment.points}` : `Handed in ${timeAgo(r.submission.submitted_at)}`}
              {r.submission?.late && " · late"}
            </span>
          </div>
          {r.submission && <GradeForm assignment={assignment} sub={r.submission} onSaved={() => { list.reload(); onChange(); }} />}
        </li>
      ))}
    </ul>
  );
}

function GradeForm({ assignment, sub, onSaved }: { assignment: Assignment; sub: Submission; onSaved: () => void }) {
  const [score, setScore] = useState(sub.score === null ? "" : String(sub.score));
  const [rows, setRows] = useState<string[]>(assignment.rubric.map((_, i) => (sub.rubric_scores ? String(sub.rubric_scores[i]) : "")));
  const [feedback, setFeedback] = useState(sub.feedback);
  const hasRubric = assignment.rubric.length > 0;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const body = hasRubric ? { rubric_scores: rows.map(Number), feedback } : { score: Number(score), feedback };
      await api(`/api/assignments/${assignment.id}/submissions/${sub.id}/`, { body });
      onSaved();
    } catch (err) {
      setError(msg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-2 rounded-xl bg-mist p-3">
      {sub.text && <p className="whitespace-pre-line text-sm">{sub.text}</p>}
      {sub.link && <a href={sub.link} target="_blank" rel="noopener noreferrer" className="block break-all text-sm font-semibold text-orange-deep underline">{sub.link}</a>}
      <HandInFile assignmentId={assignment.id} sub={sub} />
      {hasRubric && (
        <div className="space-y-2">
          {assignment.rubric.map((r, i) => (
            <div key={i} className="flex items-center justify-between gap-3">
              <label htmlFor={`rs-${sub.id}-${i}`} className="text-sm">{r.criterion}</label>
              <span className="flex shrink-0 items-center gap-1 text-sm text-slate">
                <span className="block w-20"><input id={`rs-${sub.id}-${i}`} type="number" required min={0} max={r.points} inputMode="numeric" className={inputClass}
                  value={rows[i]} onChange={(e) => setRows(rows.map((x, j) => (j === i ? e.target.value : x)))} /></span>
                / {r.points}
              </span>
            </div>
          ))}
          <p className="text-right text-sm font-semibold">Total {rows.reduce((t, x) => t + (Number(x) || 0), 0)} / {assignment.points}</p>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        {!hasRubric && (
          <Field label={`Score out of ${assignment.points}`}>
            {(id) => <div className="w-28"><input id={id} type="number" required min={0} max={assignment.points} inputMode="numeric" className={inputClass} value={score} onChange={(e) => setScore(e.target.value)} /></div>}
          </Field>
        )}
        <div className="min-w-48 flex-1">
          <Field label="Feedback (optional)">{(id) => <input id={id} className={inputClass} value={feedback} onChange={(e) => setFeedback(e.target.value)} />}</Field>
        </div>
        <Button type="submit" busy={busy}>{sub.graded_at ? "Update grade" : "Save grade"}</Button>
      </div>
      {error && <Notice tone="warn">{error}</Notice>}
    </form>
  );
}
