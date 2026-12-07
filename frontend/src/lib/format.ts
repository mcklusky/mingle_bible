const TZ = "Africa/Accra";

export function eventWhen(startsAt: string, endsAt?: string) {
  const s = new Date(startsAt);
  const day = s.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
  const time = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  return endsAt ? `${day} · ${time(s)}–${time(new Date(endsAt))}` : `${day} · ${time(s)}`;
}

export function dayBadge(iso: string) {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString("en-GB", { day: "numeric", timeZone: TZ }),
    month: d.toLocaleDateString("en-GB", { month: "short", timeZone: TZ }).toUpperCase(),
  };
}

export function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: TZ });
}

export function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

// shortcut: Ghana (Africa/Accra) is UTC+0 all year, so <input type="datetime-local"> values are UTC; use a tz library if the app leaves Ghana.
export const toLocalInput = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16) : "");
export const fromLocalInput = (value: string) => (value ? `${value}:00Z` : null);

export const KIND_LABEL = {
  activity: "Activity", service: "Service project", temple_trip: "Temple trip", devotional: "Devotional", conference: "Conference",
} as const;
