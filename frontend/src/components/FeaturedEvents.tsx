"use client";

import { MapPin, QrCode } from "lucide-react";
import Link from "next/link";

import { liveLabel } from "@/components/EventCard";
import { api } from "@/lib/api";
import { dayBadge } from "@/lib/format";
import type { CountPage, Event } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

/** Swipeable "what's on near you" strip: big cover cards with a date badge, then the check-in shortcut. */
export function FeaturedEvents() {
  const events = useLoad<CountPage<Event>>("home-featured", () => api("/api/events/"));
  const list = (events.data?.results ?? []).filter((e) => e.status === "published").slice(0, 6);
  if (!list.length) return null;
  return (
    <section aria-labelledby="featured" className="-mx-4 [contain:inline-size] sm:mx-0">
      <h2 id="featured" className="sr-only">Coming up near you</h2>
      <ul className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:scroll-px-0 sm:px-0">
        {list.map((e) => <Featured key={e.id} event={e} />)}
      </ul>
    </section>
  );
}

function Featured({ event }: { event: Event }) {
  const badge = dayBadge(event.starts_at);
  const live = liveLabel(event.starts_at, event.ends_at);
  return (
    <li className="w-[78%] shrink-0 snap-start sm:w-72">
      <Link href={`/events/${event.id}`} className="group relative block aspect-[4/3] overflow-hidden rounded-[1.4rem] bg-navy text-white focus-visible:ring-2 focus-visible:ring-orange">
        {event.cover_image ? (
          // eslint-disable-next-line @next/next/no-img-element -- event covers are optimized WebP uploads
          <img src={event.cover_image} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <div aria-hidden className="absolute inset-0 bg-[radial-gradient(120%_80%_at_100%_0%,#2a56c7_0%,transparent_60%),linear-gradient(160deg,#173682,#092363)]" />
        )}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
        <div className="absolute left-3 top-3 flex flex-col items-center rounded-xl bg-white px-2.5 py-1.5 text-navy shadow">
          <span className="font-display text-xl font-extrabold leading-none">{badge.day}</span>
          <span className="text-[10px] font-bold tracking-wider">{badge.month}</span>
        </div>
        {live && <span className="absolute right-3 top-3 rounded-full bg-spark px-2.5 py-1 text-[11px] font-bold text-on-spark">{live}</span>}
        <div className="absolute inset-x-0 bottom-0 p-4">
          <p className="flex items-center gap-1 truncate text-xs font-semibold text-white/80">
            <MapPin className="size-3.5 shrink-0" aria-hidden /> {event.venue_name || event.gathering_place_name}
          </p>
          <p className="mt-1 line-clamp-2 font-display text-xl font-extrabold leading-tight">{event.title}</p>
        </div>
      </Link>
    </li>
  );
}

export function QuickCheckIn() {
  return (
    <Link href="/qr" className="flex items-center gap-4 rounded-[var(--radius-card)] bg-navy p-4 text-white focus-visible:ring-2 focus-visible:ring-orange">
      <div className="min-w-0 flex-1">
        <p className="font-display text-lg font-bold">Quick check-in</p>
        <p className="text-sm text-white/75">At an activity? Show your code at the door.</p>
      </div>
      <span className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-spark px-4 font-bold text-on-spark">
        <QrCode className="size-5" aria-hidden /> My code
      </span>
    </Link>
  );
}
