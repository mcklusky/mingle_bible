"use client";

import { Award, BookOpen, CalendarClock, CalendarDays, ClipboardList, Plus } from "lucide-react";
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
import type { ClassSession, Course, CourseCategory, LearningTodo } from "@/lib/types";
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

  return (
    <div className="space-y-4">
      <PageTitle action={isLeader(me) && <LinkButton variant="navy" href="/learn/new"><Plus className="size-4" aria-hidden /> New class</LinkButton>}>
        Learn
      </PageTitle>
      <ComeFollowMeCard />
      <Link href="/study" className="flex min-h-11 items-center justify-between rounded-[var(--radius-card)] bg-navy px-4 py-3 font-semibold text-white">
        Come Follow Me, devotionals and spotlights <span aria-hidden>→</span>
      </Link>
      <Link href="/scriptures" className="flex min-h-11 items-center justify-between rounded-[var(--radius-card)] bg-surface px-4 py-3 font-semibold ring-1 ring-line hover:ring-slate/40">
        <span className="flex items-center gap-2"><BookOpen className="size-5 text-orange-deep" aria-hidden /> Scriptures</span> <span aria-hidden>→</span>
      </Link>
      <ChurchBookLinks />
      <YsaResources />

      <Link href="/learn/calendar" className="flex min-h-11 items-center justify-between rounded-[var(--radius-card)] bg-surface px-4 py-3 font-semibold ring-1 ring-line hover:ring-slate/40">
        <span className="flex items-center gap-2"><CalendarDays className="size-5 text-orange-deep" aria-hidden /> Class calendar</span> <span aria-hidden>→</span>
      </Link>
      {!!(todo.data?.due.length || todo.data?.to_grade.length) && (
        <Card className="space-y-2">
          <h2 className="flex items-center gap-2 font-display font-bold"><ClipboardList className="size-5 text-orange-deep" aria-hidden /> To do</h2>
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
      )}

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
                <p className="text-sm text-slate">
                  {[c.schedule, c.mode === "online" ? "Online" : c.venue, dateRange(c.starts_on, c.ends_on)].filter(Boolean).join(" · ")}
                </p>
                {c.teacher_name && <p className="text-sm text-slate">Teacher: {c.teacher_name}</p>}
                {c.my_enrollment && ENROLLMENT[c.my_enrollment] && <p className="text-sm font-semibold text-orange-deep">{ENROLLMENT[c.my_enrollment]}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <LinkButton variant="ghost" href="/learn/certificates" className="w-full"><Award className="size-4" aria-hidden /> My certificates</LinkButton>
    </div>
  );
}
