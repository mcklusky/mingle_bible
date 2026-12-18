"use client";

import { CalendarDays, List } from "lucide-react";
import { useState } from "react";

import { ChurchBroadcasts } from "@/components/ChurchBroadcasts";
import { EventCalendar } from "@/components/EventCalendar";
import { EventCard } from "@/components/EventCard";
import { Button, Chip, EmptyState, ErrorState, PageTitle, Spinner, StaleNotice } from "@/components/ui";
import { api } from "@/lib/api";
import type { CountPage, Event } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const FILTERS = [
  { key: "", label: "All" },
  { key: "mine=1", label: "My events" },
  { key: "audience=ward", label: "My ward" },
  { key: "audience=stake", label: "My stake" },
  { key: "audience=national", label: "All Ghana" },
  { key: "kind=service", label: "Service" },
  { key: "kind=temple_trip", label: "Temple trips" },
  { key: "kind=conference", label: "Conferences" },
  { key: "kind=devotional", label: "Devotionals" },
];

export default function EventsPage() {
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<"list" | "calendar">("list");
  const [extra, setExtra] = useState<{ page: number; items: Event[] }>({ page: 1, items: [] });
  const list = useLoad<CountPage<Event>>(`events-${filter}`, async () => {
    setExtra({ page: 1, items: [] });
    return api(`/api/events/?${filter}`);
  }, true);
  const [busy, setBusy] = useState(false);

  const all = [...(list.data?.results ?? []), ...extra.items];
  const hasMore = !!list.data && all.length < list.data.count;

  async function more() {
    setBusy(true);
    try {
      const next = await api<CountPage<Event>>(`/api/events/?${filter}&page=${extra.page + 1}`);
      setExtra((x) => ({ page: x.page + 1, items: [...x.items, ...next.results] }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageTitle action={
        <div className="flex rounded-full bg-surface p-1 ring-1 ring-line" role="group" aria-label="View">
          {([["list", "List", List], ["calendar", "Calendar", CalendarDays]] as const).map(([v, label, Icon]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
              className={`flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${view === v ? "bg-navy text-white" : "text-ink"}`}>
              <Icon className="size-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
      }>Events</PageTitle>
      <div className="-mx-3 mb-4 flex gap-2 no-scrollbar overflow-x-auto px-3 pb-1 sm:-mx-5 sm:px-5 md:mx-0 md:px-0" role="group" aria-label="Filter events">
        {FILTERS.map((f) => <Chip key={f.key} active={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</Chip>)}
      </div>
      <StaleNotice show={list.stale} />
      {view === "calendar" ? (
        <EventCalendar filter={filter} />
      ) : list.loading && !list.data ? (
        <Spinner />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : all.length === 0 ? (
        <EmptyState icon={<CalendarDays className="size-8" />} title="No upcoming events" body="Check back soon. Leaders add new events every week." />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">{all.map((e) => <EventCard key={e.id} event={e} />)}</ul>
      )}
      {view === "list" && hasMore && <Button variant="ghost" full busy={busy} className="mt-4" onClick={more}>Show more</Button>}
      {view === "list" && <div className="mt-6"><ChurchBroadcasts title="Church-wide conferences and devotionals" /></div>}
    </div>
  );
}
