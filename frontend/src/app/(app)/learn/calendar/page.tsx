"use client";

import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList, GraduationCap } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button, EmptyState, ErrorState, PageTitle, Spinner, StaleNotice } from "@/components/ui";
import { api } from "@/lib/api";
import type { CalendarItem } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const DAYS = 28;
const TZ = "Africa/Accra";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ }); // YYYY-MM-DD
const addDays = (key: string, n: number) => dayKey(new Date(new Date(key + "T12:00:00Z").getTime() + n * 86400_000));
const dayTitle = (key: string) => new Date(key + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });

export default function LearningCalendarPage() {
  const [today] = useState(() => dayKey(new Date()));
  const [start, setStart] = useState(today);
  const list = useLoad<CalendarItem[]>(`learn-cal-${start}`, () => api(`/api/learning/calendar/?start=${start}&days=${DAYS}`), true);

  const byDay = new Map<string, CalendarItem[]>();
  for (const item of list.data ?? []) {
    const k = dayKey(new Date(item.at));
    byDay.set(k, [...(byDay.get(k) ?? []), item]);
  }
  const range = `${new Date(start + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} – ${new Date(addDays(start, DAYS - 1) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`;

  return (
    <div className="space-y-4">
      <Link href="/learn" className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> Learn
      </Link>
      <PageTitle>Class calendar</PageTitle>
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" aria-label="Previous 4 weeks" onClick={() => setStart(addDays(start, -DAYS))}><ChevronLeft className="size-5" aria-hidden /></Button>
        <div className="text-center">
          <p className="font-semibold" aria-live="polite">{range}</p>
          {start !== today && <button type="button" className="min-h-11 px-2 text-sm font-semibold text-orange-deep underline" onClick={() => setStart(today)}>Back to today</button>}
        </div>
        <Button variant="ghost" aria-label="Next 4 weeks" onClick={() => setStart(addDays(start, DAYS))}><ChevronRight className="size-5" aria-hidden /></Button>
      </div>
      <StaleNotice show={list.stale} />

      {list.loading && !list.data ? <Spinner /> : list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !byDay.size ? (
        <EmptyState icon={<CalendarDays className="size-8" />} title="Nothing scheduled" body="Classes and assignment due dates from the classes you're in will show here." />
      ) : (
        <ol className="space-y-4">
          {[...byDay.entries()].map(([day, items]) => (
            <li key={day} className="space-y-2">
              <h2 className="font-display font-bold">{day === today ? `Today · ${dayTitle(day)}` : dayTitle(day)}</h2>
              <ul className="space-y-2">
                {items.map((item) => {
                  const href = item.kind === "assignment" ? `/learn/assignments/${item.id}` : item.teaching ? `/learn/${item.course}/manage?tab=Sessions` : `/learn/${item.course}`;
                  const Icon = item.kind === "assignment" ? ClipboardList : GraduationCap;
                  return (
                    <li key={item.kind + item.id}>
                      <Link href={href} className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface px-4 py-3 hover:ring-2 hover:ring-navy/10">
                        <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{time(item.at)}</span>
                        <Icon className="size-5 shrink-0 text-orange-deep" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{item.kind === "assignment" ? `Due: ${item.title}` : item.title}</span>
                          <span className="block truncate text-sm text-slate">{[item.course_title, item.teaching && "You're teaching", item.note].filter(Boolean).join(" · ")}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
