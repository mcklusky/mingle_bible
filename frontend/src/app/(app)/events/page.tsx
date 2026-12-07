"use client";

import { CalendarDays } from "lucide-react";
import { useState } from "react";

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
];

export default function EventsPage() {
  const [filter, setFilter] = useState("");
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
      <PageTitle>Events</PageTitle>
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Filter events">
        {FILTERS.map((f) => <Chip key={f.key} active={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</Chip>)}
      </div>
      <StaleNotice show={list.stale} />
      {list.loading && !list.data ? (
        <Spinner />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : all.length === 0 ? (
        <EmptyState icon={<CalendarDays className="size-8" />} title="No upcoming events" body="Check back soon. Leaders add new events every week." />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">{all.map((e) => <EventCard key={e.id} event={e} />)}</ul>
      )}
      {hasMore && <Button variant="ghost" full busy={busy} className="mt-4" onClick={more}>Show more</Button>}
    </div>
  );
}
