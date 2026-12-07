import { ChevronRight, MapPin, Users } from "lucide-react";
import Link from "next/link";

import { dayBadge, eventWhen, KIND_LABEL } from "@/lib/format";
import type { Event, RegistrationStatus } from "@/lib/types";

const STATUS_LABEL: Record<RegistrationStatus, string> = {
  confirmed: "You're going",
  pending: "Awaiting approval",
  waitlist: "On the waitlist",
  rejected: "Not approved",
  cancelled: "",
};

const HOUR = 3_600_000;

/** "Now" moments get the logo orange. Events without an end time count as two hours long. */
export function liveLabel(startsAt: string, endsAt: string | null, now = Date.now()) {
  const start = Date.parse(startsAt);
  const end = endsAt ? Date.parse(endsAt) : start + 2 * HOUR;
  if (now >= start && now < end) return "Happening now";
  if (start > now && start - now <= 2 * HOUR) return "Starting soon";
  if (start > now && new Date(start).toDateString() === new Date(now).toDateString()) return "Today";
  return "";
}

export function EventCard({ event }: { event: Event }) {
  const badge = dayBadge(event.starts_at);
  const live = event.status === "published" ? liveLabel(event.starts_at, event.ends_at) : "";
  const mine = event.my_registration ? STATUS_LABEL[event.my_registration] : "";
  return (
    <li>
      <Link href={`/events/${event.id}`} className="surface-gloss group block overflow-hidden rounded-[var(--radius-card)] border-line transition-colors hover:bg-mist focus-visible:ring-2 focus-visible:ring-orange">
        {event.cover_image && (
          // eslint-disable-next-line @next/next/no-img-element -- event covers are optimized WebP uploads
          <img src={event.cover_image} alt="" loading="lazy" className="aspect-[2.2/1] w-full object-cover" />
        )}
        <div className="flex gap-4 p-4">
          <div className="flex size-[68px] shrink-0 flex-col items-center justify-center rounded-xl bg-mist text-ink">
            <span className="font-display text-[1.65rem] font-extrabold leading-none">{badge.day}</span>
            <span className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-orange">{badge.month}</span>
          </div>
          <div className="min-w-0 flex-1 py-0.5">
            {event.kind !== "activity" && <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-orange-deep">{KIND_LABEL[event.kind]}</p>}
            <p className="truncate font-display text-base font-bold leading-snug group-hover:text-orange-deep">{event.title}</p>
            <p className="mt-1 text-sm text-slate">{eventWhen(event.starts_at, event.ends_at)}</p>
            <p className="mt-1 flex items-center gap-1 truncate text-sm text-slate">
              <MapPin className="size-3.5 shrink-0 text-orange-deep" aria-hidden />
              {event.venue_name || event.gathering_place_name}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
              {live && <span className="rounded-full bg-spark px-2.5 py-1 font-bold text-on-spark">{live}</span>}
              {event.status === "cancelled" && <span className="rounded-full bg-red-500/10 px-2.5 py-1 text-red-300">Cancelled</span>}
              {event.status === "draft" && <span className="rounded-full bg-mist px-2.5 py-1 text-slate">Draft</span>}
              {mine && <span className="rounded-full bg-orange/10 px-2.5 py-1 text-orange-deep">{mine}</span>}
              {!mine && event.spots_left === 0 && <span className="rounded-full bg-mist px-2.5 py-1 text-slate">Full · waitlist</span>}
            </div>
          </div>
        </div>
      </Link>
    </li>
  );
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Accra" });

/** Compact row for side lists: a time chip, the title, where, and who's coming. */
export function EventRow({ event }: { event: Event }) {
  const live = event.status === "published" ? liveLabel(event.starts_at, event.ends_at) : "";
  return (
    <li>
      <Link href={`/events/${event.id}`} className="surface-gloss group flex items-center gap-3 rounded-[var(--radius-card)] p-3.5 transition-colors hover:bg-mist focus-visible:ring-2 focus-visible:ring-orange">
        <div className="min-w-0 flex-1">
          <p className="inline-flex rounded-full bg-mist px-2.5 py-0.5 text-[11px] font-bold text-orange-deep">
            {clock(event.starts_at)}{event.ends_at && `–${clock(event.ends_at)}`} · {day(event.starts_at)}
          </p>
          <p className="mt-1.5 truncate font-display font-bold leading-snug group-hover:text-orange-deep">{event.title}</p>
          <p className="mt-0.5 flex items-center gap-1 truncate text-sm text-slate">
            <MapPin className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{event.venue_name || event.gathering_place_name}</span>
          </p>
          <p className="mt-1 flex items-center gap-1 text-xs text-slate">
            <Users className="size-3.5" aria-hidden /> {event.confirmed_count} going
            {live && <span className="ml-1 rounded-full bg-spark px-2 py-0.5 font-bold text-on-spark">{live}</span>}
          </p>
        </div>
        <ChevronRight className="size-5 shrink-0 text-slate" aria-hidden />
      </Link>
    </li>
  );
}
