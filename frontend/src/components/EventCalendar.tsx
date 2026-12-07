"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { api } from "@/lib/api";
import type { CountPage, Event } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

import { EventCard } from "./EventCard";
import { EmptyState, ErrorState, Spinner, StaleNotice } from "./ui";

// Dates are worked out in UTC: Ghana (Africa/Accra) is UTC+0 with no daylight saving.
// shortcut: UTC day keys, switch to a timezone library when the app leaves GMT countries.
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

async function monthEvents(filter: string, from: string, to: string) {
  const all: Event[] = [];
  for (let page = 1; ; page++) {
    const r = await api<CountPage<Event>>(`/api/events/?${filter}&from=${from}&to=${to}&page=${page}`);
    all.push(...r.results);
    if (all.length >= r.count || r.results.length === 0) return all;
  }
}

/** Month grid of events; tap a day to list its events below. `filter` = the Events page's query string. */
export function EventCalendar({ filter }: { filter: string }) {
  const today = dayKey(new Date());
  const [month, setMonth] = useState(() => today.slice(0, 7) + "-01");
  const [picked, setPicked] = useState(today);

  const first = new Date(month + "T00:00:00Z");
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  const list = useLoad(`cal-${filter}-${month}`, () => monthEvents(filter, month, dayKey(last)), true);

  // Each event appears on every day it covers within the month.
  const byDay = new Map<string, Event[]>();
  for (const e of list.data ?? []) {
    for (let d = new Date(dayKey(new Date(e.starts_at)) + "T00:00:00Z"); d <= new Date(e.ends_at) && d <= last; d.setUTCDate(d.getUTCDate() + 1)) {
      const k = dayKey(d);
      byDay.set(k, [...(byDay.get(k) ?? []), e]);
    }
  }

  const lead = (first.getUTCDay() + 6) % 7; // Monday-first grid
  const cells = Array.from({ length: lead + last.getUTCDate() }, (_, i) =>
    i < lead ? null : dayKey(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), i - lead + 1))),
  );
  const shift = (n: number) => {
    const m = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + n, 1));
    setMonth(dayKey(m));
    setPicked(today.startsWith(dayKey(m).slice(0, 7)) ? today : dayKey(m));
  };
  const title = first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const dayEvents = byDay.get(picked) ?? [];
  const pickedLabel = new Date(picked + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  return (
    <div className="space-y-4 md:grid md:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] md:items-start md:gap-8 md:space-y-0">
      <section aria-label="Calendar" className="rounded-[var(--radius-card)] bg-white p-4 shadow-[0_1px_2px_rgba(10,36,99,0.06)]">
        <div className="mb-3 flex items-center justify-between">
          <button type="button" onClick={() => shift(-1)} disabled={month <= today.slice(0, 7) + "-01"} aria-label="Previous month"
            className="grid size-11 place-items-center rounded-full text-navy hover:bg-navy/5 disabled:opacity-30">
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <h2 className="font-display text-lg font-bold" aria-live="polite">{title}</h2>
          <button type="button" onClick={() => shift(1)} aria-label="Next month" className="grid size-11 place-items-center rounded-full text-navy hover:bg-navy/5">
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </div>
        <div className="grid grid-cols-7 text-center text-xs font-semibold text-slate" aria-hidden>
          {WEEKDAYS.map((w) => <span key={w} className="py-1">{w}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((k, i) => {
            if (!k) return <span key={`x${i}`} />;
            const n = byDay.get(k)?.length ?? 0;
            const isPicked = k === picked;
            return (
              <button key={k} type="button" onClick={() => setPicked(k)} aria-pressed={isPicked}
                aria-label={`${k}${n ? `, ${n} event${n > 1 ? "s" : ""}` : ""}`}
                className={`flex aspect-square flex-col items-center justify-center rounded-xl text-sm font-semibold transition ${
                  isPicked ? "bg-navy text-white" : k === today ? "ring-2 ring-orange" : "hover:bg-navy/5"} ${k < today ? "opacity-40" : ""}`}>
                {Number(k.slice(8))}
                <span className={`mt-0.5 size-1.5 rounded-full ${n ? (isPicked ? "bg-orange" : "bg-orange-deep") : "bg-transparent"}`} />
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="day-title" className="space-y-3">
        <StaleNotice show={list.stale} />
        <h2 id="day-title" className="font-display text-lg font-bold">{pickedLabel}</h2>
        {list.loading && !list.data ? (
          <Spinner />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={list.reload} />
        ) : dayEvents.length === 0 ? (
          <EmptyState icon={<CalendarDays className="size-8" />} title="Nothing on this day" body="Days with a dot have events." />
        ) : (
          <ul className="space-y-3">{dayEvents.map((e) => <EventCard key={e.id} event={e} />)}</ul>
        )}
      </section>
    </div>
  );
}
