"use client";

import { ArrowRight, CheckCircle2, ClipboardList, ChevronLeft, Circle, GraduationCap, MapPin, PartyPopper, Share2, Users, Video, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Feed } from "@/components/Feed";
import { CoverImage } from "@/components/CoverImage";
import { Button, Card, ErrorState, LinkButton, Notice, Spinner, StaleNotice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { eventWhen } from "@/lib/format";
import { CATEGORY, dateRange, dueLabel, ENROLLMENT } from "@/lib/learning";
import type { Assignment, ClassSession, Course, CourseProgress, Lesson, Quiz } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function CoursePage() {
  const { id } = useParams<{ id: string }>();
  const course = useLoad<Course>(`course-${id}`, () => api(`/api/courses/${id}/`), true);
  const lessons = useLoad<Lesson[]>(`lessons-${id}`, () => api(`/api/courses/${id}/lessons/`), true);
  const sessions = useLoad<ClassSession[]>(`sessions-${id}`, () => api(`/api/courses/${id}/sessions/`), true);
  const quizzes = useLoad<Quiz[]>(`quizzes-${id}`, () => api(`/api/courses/${id}/quizzes/`));
  const assignments = useLoad<Assignment[]>(`assignments-${id}`, () => api(`/api/courses/${id}/assignments/`), true);
  const progress = useLoad<CourseProgress>(`progress-${id}`, () => api(`/api/courses/${id}/progress/`));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [now] = useState(() => Date.now());
  const [shared, setShared] = useState(false);

  if (course.loading && !course.data) return <Spinner />;
  if (course.error) return <ErrorState error={course.error} onRetry={course.reload} />;
  const c = course.data!;
  const inClass = c.my_enrollment === "enrolled" || c.my_enrollment === "completed";
  const open = inClass || c.can_manage;

  async function join(path: "enroll" | "drop") {
    if (path === "drop" && !confirm(`Leave ${c.title}?`)) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/courses/${id}/${path}/`, { method: "POST" });
      [course, lessons, assignments, progress].forEach((x) => x.reload());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: c.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setShared(true);
      }
    } catch {
      // the person closed the share sheet
    }
  }

  const p = progress.data;
  const upcoming = (sessions.data ?? []).filter((s) => new Date(s.starts_at).getTime() > now - 3 * 3600_000);
  const lessonRows = lessons.data ?? [];
  const quizRows = open ? quizzes.data ?? [] : [];
  const learningPath = lessonRows.flatMap((lesson) => [
    { kind: "lesson" as const, id: lesson.id, title: lesson.title, done: lesson.done, href: `/learn/lessons/${lesson.id}`, meta: lesson.scriptures || "Lesson" },
    ...quizRows.filter((quiz) => quiz.lesson === lesson.id).map((quiz) => ({
      kind: "quiz" as const, id: quiz.id, title: quiz.title, done: quiz.passed, href: `/learn/quizzes/${quiz.id}`,
      meta: quiz.passed ? `Passed · ${quiz.best_score}%` : quiz.best_score !== null ? `Best ${quiz.best_score}% · try again anytime` : `${quiz.questions.length} questions · untimed`,
    })),
  ]).concat(quizRows.filter((quiz) => !quiz.lesson || !lessonRows.some((lesson) => lesson.id === quiz.lesson)).map((quiz) => ({
    kind: "quiz" as const, id: quiz.id, title: quiz.title, done: quiz.passed, href: `/learn/quizzes/${quiz.id}`,
    meta: quiz.passed ? `Passed · ${quiz.best_score}%` : quiz.best_score !== null ? `Best ${quiz.best_score}% · try again anytime` : `${quiz.questions.length} questions · untimed`,
  })));
  const nextItem = learningPath.find((item) => !item.done);

  return (
    <div className="space-y-4">
      <Link href="/learn" className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> Learn
      </Link>
      <StaleNotice show={course.stale} />
      <header>
        <div className="relative overflow-hidden rounded-[var(--radius-card)]">
          <CoverImage label={`${CATEGORY[c.category]} image coming soon`} />
          <p className="absolute left-4 top-4 inline-flex rounded-full bg-navy px-3 py-1 text-xs font-bold text-white">{CATEGORY[c.category]}{!c.is_published && " · Draft"}</p>
        </div>
        <div className="surface-card relative mx-3 -mt-10 flex items-center gap-3 rounded-2xl p-3.5 sm:mx-6">
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-bold">{dateRange(c.starts_on, c.ends_on) || "Dates to be set"}</p>
            {c.schedule && <p className="truncate text-slate">{c.schedule}</p>}
          </div>
          <Button variant="ghost" className="shrink-0" onClick={share}><Share2 className="size-4" aria-hidden /> {shared ? "Link copied" : "Share"}</Button>
        </div>
      </header>

      <section className="space-y-3">
        <h1 className="font-display text-[1.75rem] font-extrabold leading-tight">{c.title}</h1>
        <ul className="space-y-2">
          {c.teacher_name && <Detail icon={GraduationCap} label="Teacher" value={c.teacher_name} />}
          <Detail icon={c.mode === "online" ? Video : MapPin} label={c.mode === "online" ? "Online class" : c.gathering_place_name} value={c.mode === "online" ? "Join from anywhere" : c.venue || c.gathering_place_name} />
          <Detail icon={Users} label="Classmates" value={`${c.enrolled_count} enrolled${c.capacity ? ` · ${Math.max(c.capacity - c.enrolled_count, 0)} spots left` : ""}`} />
        </ul>
        {c.meeting_url && (
          <a href={c.meeting_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 font-semibold text-orange-deep underline">
            <Video className="size-4" aria-hidden /> Join the online class
          </a>
        )}
        {c.my_enrollment && ENROLLMENT[c.my_enrollment] && <Notice>{ENROLLMENT[c.my_enrollment]}{c.my_enrollment === "pending" && ". The teacher will let you know."}</Notice>}
        <div className="flex flex-wrap gap-2">
          {(!c.my_enrollment || c.my_enrollment === "dropped") && c.is_published && (
            <Button busy={busy} onClick={() => join("enroll")}>{c.requires_approval ? "Ask to join" : "Join class"}</Button>
          )}
          {(c.my_enrollment === "enrolled" || c.my_enrollment === "pending") && <Button variant="ghost" busy={busy} onClick={() => join("drop")}>Leave class</Button>}
          {c.can_manage && <LinkButton variant="navy" href={`/learn/${id}/manage`}>Manage class</LinkButton>}
        </div>
        {error && <Notice tone="warn">{error}</Notice>}
      </section>

      {inClass && (upcoming[0] || (p && p.sessions_held > 0)) && (
        <section aria-labelledby="your-class" className="space-y-2">
          <h2 id="your-class" className="font-display text-lg font-bold">Your class</h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {upcoming[0] && (
              <div className="rounded-2xl bg-navy p-4 text-white">
                <p className="text-xs font-semibold text-white/70">Next class</p>
                <p className="mt-1 font-display text-lg font-bold">{eventWhen(upcoming[0].starts_at)}</p>
                {upcoming[0].lesson_title && <p className="mt-0.5 truncate text-sm text-white/80">{upcoming[0].lesson_title}</p>}
              </div>
            )}
            {p && p.sessions_held > 0 && (
              <div className="surface-card flex items-center justify-between gap-3 rounded-2xl p-4">
                <div>
                  <p className="text-xs font-semibold text-slate">Attendance</p>
                  <p className="mt-1 font-display text-lg font-bold">{p.sessions_attended} of {p.sessions_held} classes</p>
                </div>
                <span className="rounded-full bg-spark px-3 py-1 font-display font-extrabold text-on-spark">{Math.round((100 * p.sessions_attended) / p.sessions_held)}%</span>
              </div>
            )}
          </div>
        </section>
      )}

      {c.description && (
        <section aria-labelledby="about" className="space-y-1">
          <h2 id="about" className="font-display text-lg font-bold">About this class</h2>
          <p className="whitespace-pre-line leading-relaxed text-slate">{c.description}</p>
        </section>
      )}

      {inClass && p && (
        <Card className="space-y-2">
          <h2 className="font-display text-lg font-bold">My progress</h2>
          <Bar label="Lessons read" done={p.lessons_done} total={p.lessons_total} />
          <Bar label="Classes attended" done={p.sessions_attended} total={p.sessions_held} />
          <Bar label="Quizzes passed" done={p.quizzes_passed} total={p.quizzes_total} />
          {p.assignments_total > 0 && <Bar label="Assignments handed in" done={p.assignments_done} total={p.assignments_total} />}
          {p.certificate && (
            <div className="space-y-2 rounded-xl bg-spark/10 p-3 ring-1 ring-spark/30">
              <p className="flex items-center gap-2 font-semibold text-spark-text"><PartyPopper className="size-5" aria-hidden /> You finished this class. Well done!</p>
              <LinkButton variant="primary" href={`/certificates/${p.certificate}`}>View my certificate</LinkButton>
            </div>
          )}
        </Card>
      )}

      <section aria-labelledby="learning-path" className="space-y-2">
        <h2 id="learning-path" className="font-display text-lg font-bold">{inClass ? "Your learning path" : "Course outline"}</h2>
        {inClass && nextItem && (
          <Link href={nextItem.href} className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-navy px-4 py-3 font-semibold text-white">
            <span><span className="block text-xs font-medium text-white/75">{p?.lessons_done || p?.quizzes_passed ? "Continue where you left off" : "Start learning"}</span>{nextItem.title}</span>
            <ArrowRight className="size-5 shrink-0" aria-hidden />
          </Link>
        )}
        {!learningPath.length ? <p className="text-slate">No lessons or quizzes yet.</p> : (
          <ol className="space-y-2">
            {learningPath.map((item, index) => {
              const content = <>
                {item.done ? <CheckCircle2 className="size-5 shrink-0 text-emerald-700" aria-hidden /> : <Circle className="size-5 shrink-0 text-slate" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{index + 1}. {item.title}</span>
                  <span className="block truncate text-sm text-slate">{item.meta}</span>
                </span>
                {item.kind === "quiz" && <span className="shrink-0 rounded-full bg-mist px-2.5 py-1 text-xs font-semibold">Quiz</span>}
              </>;
              return <li key={item.kind + "-" + item.id}>
                {open ? <Link href={item.href} className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface px-4 py-3 hover:ring-2 hover:ring-navy/10">{content}</Link>
                  : <div className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-slate">{content}</div>}
              </li>;
            })}
          </ol>
        )}
      </section>

      {open && !!assignments.data?.length && (() => {
        const graded = assignments.data.filter((a) => a.my_submission?.graded_at);
        return (
          <section aria-labelledby="assignments" className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="assignments" className="font-display text-lg font-bold">Assignments</h2>
              {inClass && graded.length > 0 && (
                <p className="text-sm font-semibold text-slate">
                  Grade so far: {graded.reduce((t, a) => t + (a.my_submission!.score ?? 0), 0)} / {graded.reduce((t, a) => t + a.points, 0)} points
                </p>
              )}
            </div>
            <ul className="space-y-2">
              {assignments.data.map((a) => {
                const sub = a.my_submission;
                const status = c.can_manage
                  ? (a.is_published ? `${a.submitted_count} handed in${a.ungraded_count ? ` · ${a.ungraded_count} to grade` : ""}` : "Draft")
                  : sub?.graded_at ? `${sub.score} / ${a.points}` : sub ? "Handed in" : "To do";
                return (
                  <li key={a.id}>
                    <Link href={`/learn/assignments/${a.id}`} className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface px-4 py-3 hover:ring-2 hover:ring-navy/10">
                      {sub ? <CheckCircle2 className="size-5 shrink-0 text-emerald-700" aria-hidden /> : <ClipboardList className="size-5 shrink-0 text-orange-deep" aria-hidden />}
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{a.title}</span>
                        <span className="block truncate text-sm text-slate">{dueLabel(a.due_at, now)} · {a.points} points</span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${!sub && !c.can_manage ? "bg-spark text-on-spark" : "bg-mist"}`}>{status}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })()}

      {upcoming.length > 0 && (
        <section aria-labelledby="sessions" className="space-y-2">
          <h2 id="sessions" className="font-display text-lg font-bold">Coming up</h2>
          <ul className="space-y-2">
            {upcoming.slice(0, 5).map((s) => (
              <li key={s.id} className="rounded-2xl bg-surface px-4 py-3">
                <p className="font-semibold">{eventWhen(s.starts_at)}</p>
                <p className="text-sm text-slate">{[s.lesson_title, s.teacher_name && `Teacher: ${s.teacher_name}`, s.note].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="discussion" className="space-y-2">
        <h2 id="discussion" className="font-display text-lg font-bold">Class discussion</h2>
        {open ? <Feed feedType="course" feedId={c.id} canAnnounce={c.can_manage} /> : <Notice>Join the class to read and share in the discussion.</Notice>}
      </section>
    </div>
  );
}

function Bar({ label, done, total }: { label: string; done: number; total: number }) {
  const pct = total ? Math.round((100 * done) / total) : 0;
  return (
    <div>
      <div className="flex justify-between text-sm"><span>{label}</span><span className="text-slate">{done} of {total}</span></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-mist" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${pct === 100 ? "bg-spark" : "bg-orange"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Detail({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-mist text-orange-deep"><Icon className="size-5" aria-hidden /></span>
      <span className="min-w-0">
        <span className="block text-xs text-slate">{label}</span>
        <span className="block truncate font-semibold">{value}</span>
      </span>
    </li>
  );
}
