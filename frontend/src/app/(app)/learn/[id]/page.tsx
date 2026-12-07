"use client";

import { BookOpen, CheckCircle2, ChevronLeft, Circle, GraduationCap, MapPin, PartyPopper, Share2, Users, Video, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Feed } from "@/components/Feed";
import { Button, Card, ErrorState, LinkButton, Notice, Spinner, StaleNotice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { eventWhen } from "@/lib/format";
import { CATEGORY, dateRange, ENROLLMENT } from "@/lib/learning";
import type { ClassSession, Course, CourseProgress, Lesson, Quiz } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function CoursePage() {
  const { id } = useParams<{ id: string }>();
  const course = useLoad<Course>(`course-${id}`, () => api(`/api/courses/${id}/`), true);
  const lessons = useLoad<Lesson[]>(`lessons-${id}`, () => api(`/api/courses/${id}/lessons/`), true);
  const sessions = useLoad<ClassSession[]>(`sessions-${id}`, () => api(`/api/courses/${id}/sessions/`), true);
  const quizzes = useLoad<Quiz[]>(`quizzes-${id}`, () => api(`/api/courses/${id}/quizzes/`));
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
      [course, lessons, progress].forEach((x) => x.reload());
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

  return (
    <div className="space-y-4">
      <Link href="/learn" className="inline-flex min-h-11 items-center gap-1 font-semibold text-slate">
        <ChevronLeft className="size-5" aria-hidden /> Learn
      </Link>
      <StaleNotice show={course.stale} />
      <header>
        <div className="relative h-36 overflow-hidden rounded-[1.4rem] bg-[radial-gradient(120%_90%_at_100%_0%,#2a56c7_0%,transparent_60%),linear-gradient(160deg,#173682,#092363)] p-4 text-white sm:h-44">
          <BookOpen aria-hidden className="absolute -bottom-6 -right-4 size-40 text-white/10" />
          <p className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-bold">{CATEGORY[c.category]}{!c.is_published && " · Draft"}</p>
        </div>
        <div className="surface-gloss relative mx-3 -mt-10 flex items-center gap-3 rounded-2xl p-3.5 shadow-lg sm:mx-6">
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
              <div className="surface-gloss flex items-center justify-between gap-3 rounded-2xl p-4">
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
          {p.certificate && (
            <div className="space-y-2 rounded-xl bg-spark/10 p-3 ring-1 ring-spark/30">
              <p className="flex items-center gap-2 font-semibold text-spark-text"><PartyPopper className="size-5" aria-hidden /> You finished this class. Well done!</p>
              <LinkButton variant="primary" href={`/certificates/${p.certificate}`}>View my certificate</LinkButton>
            </div>
          )}
        </Card>
      )}

      <section aria-labelledby="lessons" className="space-y-2">
        <h2 id="lessons" className="font-display text-lg font-bold">Lessons</h2>
        {!lessons.data?.length ? (
          <p className="text-slate">No lessons yet.</p>
        ) : (
          <ul className="space-y-2">
            {lessons.data.map((l) => (
              <li key={l.id}>
                {open ? (
                  <Link href={`/learn/lessons/${l.id}`} className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface px-4 py-3 hover:ring-2 hover:ring-navy/10">
                    {l.done ? <CheckCircle2 className="size-5 text-emerald-300" aria-label="Read" /> : <Circle className="size-5 text-slate" aria-label="Not read yet" />}
                    <span className="font-semibold">{l.title}</span>
                    {l.scriptures && <span className="truncate text-sm text-slate">· {l.scriptures}</span>}
                  </Link>
                ) : (
                  <div className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-slate">{l.title}</div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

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

      {open && !!quizzes.data?.length && (
        <section aria-labelledby="quizzes" className="space-y-2">
          <h2 id="quizzes" className="font-display text-lg font-bold">Quizzes</h2>
          <ul className="space-y-2">
            {quizzes.data.map((q) => (
              <li key={q.id}>
                <Link href={`/learn/quizzes/${q.id}`} className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 hover:ring-2 hover:ring-navy/10">
                  <span className="font-semibold">{q.title}{!q.is_published && " (draft)"}</span>
                  <span className="text-sm text-slate">{q.passed ? `Passed · ${q.best_score}%` : q.best_score !== null ? `Best ${q.best_score}%` : `${q.questions.length} questions`}</span>
                </Link>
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
