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

export function EventCard({ event }: { event: Event }) {
  const badge = dayBadge(event.starts_at);
  const mine = event.my_registration ? STATUS_LABEL[event.my_registration] : "";
  return (
    <li>
      <Link href={`/events/${event.id}`} className="flex gap-4 rounded-[var(--radius-card)] bg-white p-4 shadow-[0_1px_2px_rgba(10,36,99,0.06)] hover:ring-2 hover:ring-navy/10">
        <div className="flex size-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-navy text-white">
          <span className="font-display text-2xl font-extrabold leading-none">{badge.day}</span>
          <span className="text-xs font-semibold tracking-wide text-orange">{badge.month}</span>
        </div>
        <div className="min-w-0 flex-1">
          {event.kind !== "activity" && <p className="text-xs font-bold uppercase tracking-wide text-orange-deep">{KIND_LABEL[event.kind]}</p>}
          <p className="truncate font-semibold">{event.title}</p>
          <p className="text-sm text-slate">{eventWhen(event.starts_at, event.ends_at)}</p>
          <p className="mt-0.5 flex items-center gap-1 truncate text-sm text-slate">
            <MapPin className="size-3.5 shrink-0" aria-hidden />
            {event.venue_name || event.gathering_place_name}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-semibold">
            {event.status === "cancelled" && <span className="rounded-full bg-red-50 px-2 py-0.5 text-red-700">Cancelled</span>}
            {event.status === "draft" && <span className="rounded-full bg-mist px-2 py-0.5 text-slate">Draft</span>}
            {mine && <span className="rounded-full bg-orange/10 px-2 py-0.5 text-orange-deep">{mine}</span>}
            {!mine && event.spots_left === 0 && <span className="rounded-full bg-mist px-2 py-0.5 text-slate">Full · waitlist</span>}
          </div>
        </div>
      </Link>
    </li>
  );
}
