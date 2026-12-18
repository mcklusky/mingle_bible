"use client";

import { CalendarDays, ChevronDown, ExternalLink, Users } from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";

const CHURCH = "https://www.churchofjesuschrist.org";
const AREA = "https://africawest.churchofjesuschrist.org";

/** Official YSA pages from the Church and the Africa West Area. Links only: each site keeps its own content current. */
const LINKS: [string, string, string][] = [
  ["Young adults", "Talks, articles and help for young adults", `${CHURCH}/study/adults/young-adults?lang=eng`],
  ["Worldwide devotionals for young adults", "Watch the latest devotionals", `${CHURCH}/study/adults/young-adults/devotionals-for-young-adults?lang=eng`],
  ["YSA in the Africa West Area", "Gathering places and YSA activities", `${AREA}/gathering-place-initiative`],
  ["Area events", "Upcoming Africa West Area events", `${AREA}/events`],
  ["Self-reliance services", "Education, jobs and starting a business", `${AREA}/self-reliance-services`],
  ["BYU-Pathway Worldwide", "Low-cost online certificates and degrees", "https://www.byupathway.edu/"],
];

type Devotional = { title: string; start: string; end: string; url: string; summary: string };

const day = (s: string, weekday = true) =>
  new Date(`${s}T12:00:00`).toLocaleDateString("en-GB", { ...(weekday && { weekday: "short" }), day: "numeric", month: "short", year: "numeric" });

/** The Church's next Worldwide Devotionals for Young Adults, read by our server from the Church Newsroom. */
function Devotionals() {
  const [events, setEvents] = useState<Devotional[]>([]);
  useEffect(() => { void api<{ events: Devotional[] }>("/api/ysa-devotionals/").then((r) => setEvents(r.events)).catch(() => {}); }, []);
  return events.map((e) => (
    <a key={e.url} href={e.url} target="_blank" rel="noopener"
      className="flex min-h-11 gap-3 rounded-[var(--radius-card)] bg-surface p-4 ring-1 ring-line hover:ring-slate/40">
      <CalendarDays className="mt-0.5 size-5 shrink-0 text-orange-deep" aria-hidden />
      <span className="min-w-0">
        <span className="block text-xs font-semibold uppercase tracking-wide text-orange-deep">
          {e.start === e.end ? day(e.start) : `${day(e.start, false)} – ${day(e.end, false)}`}
        </span>
        <span className="block font-semibold">{e.title}</span>
        {e.summary && <span className="line-clamp-2 text-sm text-slate">{e.summary}</span>}
      </span>
      <ExternalLink className="ml-auto size-4 shrink-0 text-slate" aria-hidden />
    </a>
  ));
}

/** compact: the Summit card with the other links folded away (Home). */
export function YsaResources({ compact = false }: { compact?: boolean }) {
  const list = (
    <ul className="divide-y divide-line rounded-[var(--radius-card)] bg-surface ring-1 ring-line">
      {LINKS.map(([name, note, url]) => (
        <li key={url}>
          <a href={url} target="_blank" rel="noopener" className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-mist">
            <span><span className="block font-semibold">{name}</span><span className="block text-sm text-slate">{note}</span></span>
            <ExternalLink className="size-4 shrink-0 text-slate" aria-hidden />
          </a>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="space-y-2" aria-labelledby="ysa-heading">
      <h2 id="ysa-heading" className="flex items-center gap-2 font-display font-bold"><Users className="size-5 text-orange-deep" aria-hidden /> For young single adults</h2>
      <a href="https://www.ysasummit.events/" target="_blank" rel="noopener"
        className="block rounded-[var(--radius-card)] bg-navy p-4 text-white hover:bg-navy/90">
        <p className="text-xs font-semibold uppercase tracking-wide text-orange">Africa West Area · Ages 18–35</p>
        <p className="mt-1 font-display text-lg font-bold">YSA Summit</p>
        <p className="mt-1 text-sm text-white/85">Devotionals, workshops, games, a talent show and a dinner date night with young adults from across West Africa.</p>
        <span className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-orange px-4 font-semibold">Register <ExternalLink className="size-4" aria-hidden /></span>
      </a>
      <Devotionals />
      {compact ? (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-[var(--radius-card)] bg-surface px-4 font-semibold ring-1 ring-line">
            More for young adults <ChevronDown className="size-5 text-slate transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mt-2">{list}</div>
        </details>
      ) : list}
    </section>
  );
}
