"use client";

import { ExternalLink, Radio } from "lucide-react";
import { useEffect, useState } from "react";

import { DateStub } from "@/components/EventCard";
import { api } from "@/lib/api";

/** A Church-wide conference or devotional, read by our server from the Church Newsroom. */
export type ChurchBroadcast = { title: string; start: string; end: string; time: string; url: string; summary: string };

export function useChurchBroadcasts() {
  const [events, setEvents] = useState<ChurchBroadcast[]>([]);
  useEffect(() => { void api<{ events: ChurchBroadcast[] }>("/api/church-broadcasts/").then((r) => setEvents(r.events)).catch(() => {}); }, []);
  return events;
}

const day = (s: string, year = true) =>
  new Date(`${s}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(year && { year: "numeric" }) });

/** Same shape as an EventCard, but opens the Church's page. Times are as the Church lists them (Utah time). */
export function ChurchEventCard({ event: e }: { event: ChurchBroadcast }) {
  return (
    <li>
      <a href={e.url} target="_blank" rel="noopener" className="surface-card group flex h-full overflow-hidden rounded-[var(--radius-card)] transition-shadow hover:shadow-md">
        <DateStub iso={`${e.start}T12:00:00Z`} />
        <span className="tear" aria-hidden />
        <div className="min-w-0 flex-1 px-4 py-3.5">
          <p className="line-clamp-2 font-display text-base font-bold leading-snug text-ink group-hover:text-link">{e.title}</p>
          <p className="mt-1.5 flex items-center gap-2 text-xs font-semibold text-slate">
            <span className="h-1.5 w-6 shrink-0 rounded-full bg-band-navy" aria-hidden /> Church broadcast
          </p>
          <p className="mt-1 text-sm text-slate">
            {e.start === e.end ? day(e.start) : `${day(e.start, e.start.slice(0, 4) !== e.end.slice(0, 4))} – ${day(e.end)}`}{e.time && ` · ${e.time} Utah time`}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-slate">
            <Radio className="size-3.5 shrink-0" aria-hidden /> Watch online <ExternalLink className="ml-auto size-4 shrink-0" aria-hidden />
          </p>
        </div>
      </a>
    </li>
  );
}

/** All upcoming Church broadcasts as event cards; nothing when there are none. */
export function ChurchBroadcasts({ title, limit }: { title?: string; limit?: number }) {
  const events = useChurchBroadcasts().slice(0, limit);
  if (!events.length) return null;
  return (
    <section className="space-y-2" aria-label={title ?? "Church broadcasts"}>
      {title && <h2 className="font-display font-bold">{title}</h2>}
      <ul className="grid gap-3 md:grid-cols-2">{events.map((e) => <ChurchEventCard key={e.url} event={e} />)}</ul>
    </section>
  );
}
