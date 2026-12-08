import { MapPin } from "lucide-react";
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

/** Wristband colour per event type: the band on every pass (decision 062). */
export const KIND_BAND: Record<Event["kind"], string> = {
  activity: "bg-band-orange",
  conference: "bg-band-orange",
  devotional: "bg-band-navy",
  service: "bg-band-green",
  temple_trip: "bg-band-plum",
};

const TZ = "Africa/Accra";
const weekday = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", timeZone: TZ });
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });

/** The navy date stub on the left of every pass. */
export function DateStub({ iso, className = "" }: { iso: string; className?: string }) {
  const badge = dayBadge(iso);
  return (
    <div className={`flex w-[76px] shrink-0 flex-col items-center justify-center bg-navy px-1 py-3 text-white ${className}`}>
      <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#ffb27a]">{badge.month}</span>
      <span className="font-display text-[1.9rem] font-extrabold leading-none tabular-nums">{badge.day}</span>
      <span className="mt-1 text-xs font-medium text-white/80">{weekday(iso)}</span>
    </div>
  );
}

/** Kind and state pills shared by the pass and the row. */
function Pills({ event }: { event: Event }) {
  const live = event.status === "published" ? liveLabel(event.starts_at, event.ends_at) : "";
  const mine = event.my_registration ? STATUS_LABEL[event.my_registration] : "";
  if (!live && !mine && event.status === "published" && event.spots_left !== 0) return null;
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs font-semibold">
      {live && <span className="rounded-full bg-spark px-2.5 py-1 font-bold text-on-spark">{live}</span>}
      {event.status === "cancelled" && <span className="rounded-full bg-red-500/10 px-2.5 py-1 text-red-300">Cancelled</span>}
      {event.status === "draft" && <span className="rounded-full bg-mist px-2.5 py-1 text-slate">Draft</span>}
      {mine && <span className={`rounded-full px-2.5 py-1 ${event.my_registration === "confirmed" ? "bg-emerald-500/12 text-emerald-300" : "bg-mist text-slate"}`}>{mine}</span>}
      {!mine && event.spots_left === 0 && <span className="rounded-full bg-mist px-2.5 py-1 text-slate">Full · waitlist</span>}
    </div>
  );
}

/** An event as a pass: cover (optional), navy date stub, a tear line, then the details. */
export function EventCard({ event }: { event: Event }) {
  return (
    <li>
      <Link href={`/events/${event.id}`} className="surface-card group flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] transition-shadow hover:shadow-md">
        {event.cover_image && (
          // eslint-disable-next-line @next/next/no-img-element -- event covers are optimized WebP uploads
          <img src={event.cover_image} alt="" loading="lazy" className="aspect-[2.4/1] w-full object-cover" />
        )}
        <div className="flex flex-1">
          <DateStub iso={event.starts_at} />
          <span className="tear" aria-hidden />
          <div className="min-w-0 flex-1 px-4 py-3.5">
            <p className="line-clamp-2 font-display text-base font-bold leading-snug text-ink group-hover:text-link">{event.title}</p>
            <p className="mt-1.5 flex items-center gap-2 text-xs font-semibold text-slate">
              <span className={`h-1.5 w-6 shrink-0 rounded-full ${KIND_BAND[event.kind]}`} aria-hidden />
              {KIND_LABEL[event.kind]}
            </p>
            <p className="mt-1 text-sm text-slate">{eventWhen(event.starts_at, event.ends_at)}</p>
            <p className="mt-0.5 flex items-center gap-1 truncate text-sm text-slate">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{event.venue_name || event.gathering_place_name}</span>
            </p>
            <Pills event={event} />
          </div>
        </div>
      </Link>
    </li>
  );
}

/** Compact row inside a list card: a tinted date chip, the title, where and when, and who's coming. */
export function EventRow({ event }: { event: Event }) {
  const badge = dayBadge(event.starts_at);
  const live = event.status === "published" ? liveLabel(event.starts_at, event.ends_at) : "";
  return (
    <li>
      <Link href={`/events/${event.id}`} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-mist">
        <div className="flex w-12 shrink-0 flex-col items-center rounded-xl bg-mist py-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate">{weekday(event.starts_at)}</span>
          <span className="font-display text-lg font-extrabold leading-none tabular-nums text-ink">{badge.day}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 truncate font-semibold leading-snug text-ink group-hover:text-link">
            <span className={`h-1.5 w-4 shrink-0 rounded-full ${KIND_BAND[event.kind]}`} aria-hidden />
            <span className="truncate">{event.title}</span>
          </p>
          <p className="mt-0.5 truncate text-sm text-slate">
            {clock(event.starts_at)} · {event.venue_name || event.gathering_place_name}
          </p>
          {(live || event.my_registration === "confirmed") && (
            <span className="mt-1 flex gap-1.5 text-xs font-bold">
              {live && <span className="rounded-full bg-spark px-2 py-0.5 text-on-spark">{live}</span>}
              {event.my_registration === "confirmed" && <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-emerald-300">You&apos;re going</span>}
            </span>
          )}
        </div>
        <p className="shrink-0 text-right text-sm leading-tight text-slate tabular-nums">
          <span className="block font-semibold text-ink">{event.confirmed_count}</span>going
        </p>
      </Link>
    </li>
  );
}
