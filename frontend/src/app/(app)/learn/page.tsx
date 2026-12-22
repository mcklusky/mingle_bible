"use client";

import { Award, BookOpen, CalendarClock, ClipboardList, GraduationCap, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ChurchBookLinks, ComeFollowMeCard } from "@/components/ComeFollowMe";
import { YsaResources } from "@/components/YsaResources";
import { CoverImage } from "@/components/CoverImage";
import { useAuth } from "@/components/Providers";
import { Card, Chip, EmptyState, ErrorState, LinkButton, PageTitle, Spinner, StaleNotice } from "@/components/ui";
import { api } from "@/lib/api";
import { eventWhen } from "@/lib/format";
import { CATEGORY, dateRange, dueLabel, ENROLLMENT } from "@/lib/learning";
import { isLeader } from "@/lib/roles";
import type { CalendarItem, ClassSession, Course, CourseCategory, LearningTodo } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const FILTERS: { key: string; label: string }[] = [
  { key: "", label: "All classes" },
  { key: "mine=1", label: "My classes" },
  ...(Object.entries(CATEGORY) as [CourseCategory, string][]).map(([k, label]) => ({ key: `category=${k}`, label })),
];

export default function LearnPage() {
  const { me } = useAuth();
  const [filter, setFilter] = useState("");
  const list = useLoad<Course[]>(`courses-${filter}`, () => api(`/api/courses/?${filter}`), true);
  const rota = useLoad<ClassSession[]>("rota", () => api("/api/rota/"));
  const todo = useLoad<LearningTodo>("learning-todo", () => api("/api/learning/todo/"));
  const calendar = useLoad<CalendarItem[]>("learn-next-up", () => api("/api/learning/calendar/?days=28"));
  const [now] = useState(() => Date.now());
  const nextUp = calendar.data
    ?.filter((item) => new Date(item.at).getTime() >= now)
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())[0];

  return (
    <div className="space-y-4">
      <PageTitle action={isLeader(me) && <LinkButton variant="navy" href="/learn/new"><Plus className="size-4" aria-hidden /> New class</LinkButton>}>
        Learn
      </PageTitle>
      <ComeFollowMeCard />
      {nextUp && (
        <Link href={nextUp.kind === "assignment" ? `/learn/assignments/${nextUp.id}` : `/learn/${nextUp.course}`}
          className="flex min-h-20 items-center gap-3 rounded-[var(--radius-card)] bg-navy px-4 py-3 text-white hover:bg-navy/90">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10"><GraduationCap className="size-5 text-orange" aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold uppercase tracking-wide text-white/70">Up next · {nextUp.kind === "session" ? "Class" : "Assignment"}</span>
            <span className="block truncate font-display text-lg font-bold">{nextUp.title}</span>
            <span className="block truncate text-sm text-white/75">{nextUp.course_title} · {eventWhen(nextUp.at)}</span>
          </span>
          <span className="shrink-0 text-sm font-semibold">Open <span aria-hidden>→</span></span>
        </Link>
      )}

      <section className="space-y-2" aria-labelledby="my-learning-heading">
        <div className="flex items-center justify-between gap-3">
          <h2 id="my-learning-heading" className="font-display text-lg font-bold">My learning</h2>
          <Link href="/learn/calendar" className="text-sm font-semibold text-orange-deep underline">Calendar</Link>
        </div>
        {!!(todo.data?.due.length || todo.data?.to_grade.length) ? (
          <Card className="space-y-2">
            <h3 className="flex items-center gap-2 font-semibold"><ClipboardList className="size-5 text-orange-deep" aria-hidden /> To do</h3>
            <ul className="space-y-1 text-sm">
              {todo.data.to_grade.slice(0, 3).map((t) => (
                <li key={`g-${t.id}`}>
                  <Link href={`/learn/assignments/${t.id}`} className="font-semibold underline">Grade: {t.title}</Link>
                  <span className="text-slate"> · {t.course_title} · {t.waiting} waiting</span>
                </li>
              ))}
              {todo.data.due.slice(0, 5).map((t) => (
                <li key={t.id}>
                  <Link href={`/learn/assignments/${t.id}`} className="font-semibold underline">{t.title}</Link>
                  <span className="text-slate"> · {t.course_title} · {dueLabel(t.due_at)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : <p className="rounded-2xl bg-surface px-4 py-3 text-sm text-slate ring-1 ring-line">You&apos;re all caught up. Pick a class below to keep learning.</p>}
      </section>

      {!!rota.data?.length && (
        <Card className="space-y-2">
          <h2 className="flex items-center gap-2 font-display font-bold"><CalendarClock className="size-5 text-orange-deep" aria-hidden /> You&apos;re teaching</h2>
          <ul className="space-y-1 text-sm">
            {rota.data.slice(0, 3).map((s) => (
              <li key={s.id}>
                <Link href={`/learn/${s.course}/manage#sessions`} className="font-semibold underline">{s.course_title}</Link>
                <span className="text-slate"> · {eventWhen(s.starts_at)}{s.lesson_title ? ` · ${s.lesson_title}` : ""}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="-mx-4 flex gap-2 no-scrollbar overflow-x-auto px-4 pb-1" role="group" aria-label="Filter classes">
        {FILTERS.map((f) => <Chip key={f.key} active={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</Chip>)}
      </div>
      <StaleNotice show={list.stale} />

      {list.loading && !list.data ? (
        <Spinner />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : !list.data?.length ? (
        <EmptyState icon={<BookOpen className="size-8" />} title="No classes yet" body="Institute, Come, Follow Me, Pathway and skills classes will show here." />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.data.map((c) => (
            <li key={c.id}>
              <Link href={`/learn/${c.id}`} className="block h-full overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card hover:ring-2 hover:ring-navy/10">
                <CoverImage label={`${CATEGORY[c.category]} image coming soon`} />
                <div className="space-y-1 p-4">
                  <p className="text-xs font-bold text-orange-deep">{CATEGORY[c.category]}{!c.is_published && " · Draft"}</p>
                  <p className="font-semibold">{c.title}</p>
                  {c.description && <p className="line-clamp-2 text-sm leading-relaxed text-slate">{c.description}</p>}
                  <p className="text-sm text-slate">
                    {[c.schedule, c.mode === "online" ? "Online" : c.venue, dateRange(c.starts_on, c.ends_on)].filter(Boolean).join(" · ")}
                  </p>
                  {c.teacher_name && <p className="text-sm text-slate">Teacher: {c.teacher_name}</p>}
                  {c.my_enrollment && ENROLLMENT[c.my_enrollment] ? (
                    <p className="text-sm font-semibold text-orange-deep">{ENROLLMENT[c.my_enrollment]}</p>
                  ) : c.is_published && c.capacity !== null && c.enrolled_count >= c.capacity ? (
                    <p className="text-sm font-semibold text-slate">Class full</p>
                  ) : c.is_published ? (
                    <p className="text-sm font-semibold text-orange-deep">{c.requires_approval ? "Ask to join" : "Open to join"}{c.capacity ? ` · ${c.capacity - c.enrolled_count} spots left` : ""}</p>
                  ) : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <details className="group rounded-2xl">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between rounded-2xl bg-surface px-4 font-semibold ring-1 ring-line hover:bg-mist">
          Study and other resources
          <span className="text-sm text-slate transition-transform group-open:rotate-180" aria-hidden>⌄</span>
        </summary>
        <div className="mt-3 space-y-3">
          <Link href="/study" className="flex min-h-11 items-center justify-between rounded-[var(--radius-card)] bg-navy px-4 py-3 font-semibold text-white">
            Come Follow Me, devotionals and spotlights <span aria-hidden>→</span>
          </Link>
          <Link href="/scriptures" className="flex min-h-11 items-center justify-between rounded-[var(--radius-card)] bg-surface px-4 py-3 font-semibold ring-1 ring-line hover:ring-slate/40">
            <span className="flex items-center gap-2"><BookOpen className="size-5 text-orange-deep" aria-hidden /> Scriptures</span> <span aria-hidden>→</span>
          </Link>
          <ChurchBookLinks />
          <YsaResources />
        </div>
      </details>

      <LinkButton variant="ghost" href="/learn/certificates" className="w-full"><Award className="size-4" aria-hidden /> My certificates</LinkButton>
    </div>
  );
}

