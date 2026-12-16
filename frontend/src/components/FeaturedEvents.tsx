"use client";

import Link from "next/link";
import { useId } from "react";

import { EventRow } from "@/components/EventCard";
import { api } from "@/lib/api";
import type { CountPage, Event } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

/** "Coming up" on home: compact rows of published events, minus the one already shown as your next pass. */
export function FeaturedEvents({ exclude, className = "" }: { exclude?: string; className?: string }) {
  const id = useId();
  const events = useLoad<CountPage<Event>>("home-featured", () => api("/api/events/"));
  const list = (events.data?.results ?? []).filter((e) => e.status === "published" && e.id !== exclude).slice(0, 5);
  if (!list.length) return null;
  return (
    <section aria-labelledby={id} className={className}>
      <div className="mb-3 flex min-h-8 items-center justify-between">
        <h2 id={id} className="font-display text-lg font-bold">Coming up</h2>
        <Link href="/events" className="inline-flex min-h-11 items-center text-sm font-semibold text-orange-deep hover:underline">See all</Link>
      </div>
      <ul className="surface-card divide-y divide-line overflow-hidden rounded-[var(--radius-card)]">
        {list.map((e) => <EventRow key={e.id} event={e} />)}
      </ul>
    </section>
  );
}
