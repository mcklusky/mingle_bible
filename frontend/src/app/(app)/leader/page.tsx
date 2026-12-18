"use client";

import {
  Activity, ArrowDownRight, ArrowUpRight, BarChart3, CalendarPlus, CheckCircle2, ChevronDown, ChevronRight, HeartHandshake, Megaphone, Pencil, ScanLine,
  ShieldCheck, Sprout, Store, UserCheck, UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/Providers";
import { Button, Card, EmptyState, ErrorState, inputClass, LinkButton, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { KIND_BAND } from "@/components/EventCard";
import { eventWhen, KIND_LABEL, timeAgo } from "@/lib/format";
import { announceTo, can } from "@/lib/roles";
import type { EventKind, ManagedEvent, Me } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Trend = { now: number; before: number };
type Upcoming = {
  id: string; title: string; kind: EventKind; status: "draft" | "published" | "cancelled" | "completed"; starts_at: string;
  capacity: number | null; confirmed: number; waiting: number; waitlist: number;
};
type Dashboard = {
  attention: { key: string; label: string; count: number; href: string }[];
  week: { registrations: Trend; checkins: Trend; signups: Trend };
  upcoming: Upcoming[];
  activity: { at: string; kind: "registration" | "checkin" | "signup"; text: string; href: string }[];
};

const ATTENTION_ICON: Record<string, typeof UserCheck> = {
  approvals: UserCheck, requests: UserPlus, moderation: ShieldCheck, registrations: CalendarPlus,
  payments: CheckCircle2, hours: HeartHandshake, listings: Store,
};
const ACTIVITY_ICON = { registration: CalendarPlus, checkin: ScanLine, signup: UserPlus };

/** One cell of the compact 7-day strip: figure, label, and the change against last week. */
function StatCard({ label, trend }: { label: string; trend: Trend }) {
  const diff = trend.now - trend.before;
  const Arrow = diff >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="min-w-0 px-3 py-3 first:pl-4 sm:px-5 sm:py-4">
      <p className="truncate text-xs font-semibold text-slate sm:text-sm">{label}</p>
      <p className="mt-0.5 font-display text-2xl font-extrabold tabular-nums">{trend.now}</p>
      <p className={`flex items-center gap-0.5 text-xs font-semibold ${diff > 0 ? "text-emerald-300" : diff < 0 ? "text-orange-deep" : "text-slate"}`}>
        {diff !== 0 && <Arrow className="size-3.5 shrink-0" aria-hidden />}
        <span className="truncate">{diff === 0 ? "Same" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)}`}<span className="hidden sm:inline"> {diff === 0 ? "as last week" : "vs last week"}</span></span>
      </p>
    </div>
  );
}

/** Dense upcoming-event row: band, title, going count, scan/edit, and quick capacity/publish edits. Cancelling lives on the event page. */
function EventRow({ e, onChanged }: { e: Upcoming; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [capacity, setCapacity] = useState(e.capacity?.toString() ?? "");
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const fill = e.capacity ? Math.min(100, Math.round((e.confirmed / e.capacity) * 100)) : null;

  async function run(key: string, work: () => Promise<unknown>) {
    setBusy(key);
    setError(undefined);
    try {
      await work();
      setEditing(false);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
    } finally {
      setBusy(undefined);
    }
  }

  const waiting = [e.waiting && `${e.waiting} to approve`, e.waitlist && `${e.waitlist} waitlist`].filter(Boolean).join(" · ");
  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <span className={`h-9 w-1.5 shrink-0 rounded-full ${KIND_BAND[e.kind]}`} aria-label={KIND_LABEL[e.kind]} />
        <div className="min-w-0 flex-1">
          <Link href={`/leader/events/${e.id}`} className="block truncate py-1.5 font-semibold hover:underline">{e.title}</Link>
          <p className="truncate text-sm text-slate">
            {eventWhen(e.starts_at)}{e.status === "draft" && <span className="ml-1.5 rounded-full bg-mist px-2 py-0.5 text-xs font-semibold">Draft</span>}
          </p>
        </div>
        <div className="shrink-0 text-right text-sm leading-tight tabular-nums">
          <p><strong>{e.confirmed}</strong>{e.capacity ? <span className="text-slate">/{e.capacity}</span> : ""}</p>
          <p className="text-xs text-slate">going</p>
        </div>
        <div className="flex shrink-0">
          <Link href={`/leader/events/${e.id}/scan`} className="grid size-10 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink" aria-label={`Scan check-ins for ${e.title}`}><ScanLine className="size-5" /></Link>
          <Link href={`/leader/events/${e.id}/edit`} className="hidden size-10 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink sm:grid" aria-label={`Edit ${e.title}`}><Pencil className="size-5" /></Link>
        </div>
      </div>
      {fill !== null && (
        <div className="ml-[18px] mt-2 h-1.5 overflow-hidden rounded-full bg-mist" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={fill} aria-label={`${fill}% full`}>
          <div className={`h-full rounded-full ${fill >= 100 ? "bg-orange" : "bg-data"}`} style={{ width: `${fill}%` }} />
        </div>
      )}
      {editing ? (
        <form className="ml-[18px] mt-2 flex flex-wrap items-end gap-2" onSubmit={(x) => { x.preventDefault(); run("cap", () => api(`/api/events/${e.id}/`, { method: "PATCH", body: { capacity: capacity ? Number(capacity) : null } })); }}>
          <label className="text-sm font-semibold">Places
            <input type="number" min={1} inputMode="numeric" value={capacity} onChange={(x) => setCapacity(x.target.value)} placeholder="No limit"
              className={`${inputClass} mt-1 w-28`} />
          </label>
          <Button type="submit" size="sm" busy={busy === "cap"}>Save</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
        </form>
      ) : (
        <div className="ml-[18px] mt-1.5 flex flex-wrap items-center gap-x-3 text-sm">
          {waiting && <span className="font-semibold text-orange-deep">{waiting}</span>}
          <button type="button" className="min-h-11 font-semibold text-link hover:underline" onClick={() => setEditing(true)}>Change places</button>
          {e.status === "draft" && (
            <button type="button" disabled={!!busy} className="min-h-8 font-semibold text-link hover:underline disabled:opacity-50"
              onClick={() => run("pub", () => api(`/api/events/${e.id}/`, { method: "PATCH", body: { status: "published" } }))}>
              {busy === "pub" ? "Publishing…" : "Publish"}
            </button>
          )}
        </div>
      )}
      {error && <div className="mt-2"><Notice tone="warn">{error}</Notice></div>}
    </li>
  );
}

function Tool({ href, Icon, title }: { href: string; Icon: typeof UserCheck; title: string }) {
  return (
    <Link href={href} className="surface-card flex min-h-14 items-center gap-3 rounded-[var(--radius-card)] px-4 py-3 font-semibold transition-colors hover:bg-mist">
      <span className="grid size-9 place-items-center rounded-xl bg-mist text-link" aria-hidden><Icon className="size-[18px]" /></span>
      <span className="flex-1">{title}</span>
      <ChevronRight className="size-5 text-slate" aria-hidden />
    </Link>
  );
}

export default function LeaderPage() {
  const { me } = useAuth();
  const runsEvents = can(me, "events");
  const dash = useLoad<Dashboard>(runsEvents ? "leader-dashboard" : null, () => api("/api/leader/dashboard/"));
  const past = useLoad<ManagedEvent[]>(runsEvents ? "managed-events" : null, () => api("/api/reports/events/"));
  const d = dash.data;
  const attention = d ? [...d.attention].sort((a, b) => b.count - a.count) : [];
  const allClear = d && attention.every((a) => a.count === 0);
  const recent = (past.data ?? []).filter((e) => new Date(e.starts_at).getTime() < Date.parse(d?.upcoming[0]?.starts_at ?? "9999")).slice(0, 6);

  return (
    <div className="space-y-6">
      <PageTitle action={runsEvents && (
        <div className="flex flex-wrap gap-2">
          <AnnounceMenu me={me} />
          <LinkButton href="/leader/events/new" size="sm"><CalendarPlus className="size-4" aria-hidden /> New event</LinkButton>
        </div>
      )}>
        Leader dashboard
      </PageTitle>

      {runsEvents && (dash.loading && !d ? <Spinner /> : dash.error && !d ? <ErrorState error={dash.error} onRetry={dash.reload} /> : d && (
        <>
          <section aria-labelledby="attention" className="space-y-2">
            <h2 id="attention" className="font-display text-lg font-bold">{allClear ? "All caught up" : "Needs your attention"}</h2>
            {!allClear && (
              <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {attention.filter((a) => a.count).map((a) => {
                  const Icon = ATTENTION_ICON[a.key] ?? Activity;
                  return (
                    <li key={a.key}>
                      <Link href={a.href} className="flex h-full flex-col gap-2 rounded-[var(--radius-card)] bg-surface p-4 shadow-card ring-1 ring-orange/50 transition-colors hover:bg-orange/5">
                        <span className="flex items-center justify-between">
                          <Icon className="size-5 text-orange-deep" aria-hidden />
                          <span className="font-display text-2xl font-extrabold tabular-nums">{a.count}</span>
                        </span>
                        <span className="text-sm font-semibold leading-snug">{a.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {attention.some((a) => !a.count) && <p className="flex items-start gap-2 text-sm text-slate">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-300" aria-hidden />
              <span>Nothing else waiting: {attention.filter((a) => !a.count).map((a) => a.label.toLowerCase()).join(", ")}.</span>
            </p>}
          </section>

          <section aria-labelledby="week" className="space-y-2">
            <h2 id="week" className="font-display text-lg font-bold">Last 7 days</h2>
            <div className="surface-card grid grid-cols-3 divide-x divide-line rounded-[var(--radius-card)]">
              <StatCard label="Registrations" trend={d.week.registrations} />
              <StatCard label="Check-ins" trend={d.week.checkins} />
              <StatCard label="New sign-ups" trend={d.week.signups} />
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
            <section id="events" aria-labelledby="upcoming" className="scroll-mt-20 space-y-2">
              <h2 id="upcoming" className="font-display text-lg font-bold">Upcoming events</h2>
              {!d.upcoming.length ? (
                <EmptyState icon={<CalendarPlus className="size-8" />} title="Nothing scheduled" body="Create an event and you'll manage it from here."
                  action={<LinkButton href="/leader/events/new">Create an event</LinkButton>} />
              ) : (
                <ul className="surface-card divide-y divide-line overflow-hidden rounded-[var(--radius-card)]">{d.upcoming.map((e) => <EventRow key={e.id} e={e} onChanged={() => { dash.reload(); past.reload(); }} />)}</ul>
              )}
            </section>

            <section aria-labelledby="activity" className="space-y-2 lg:sticky lg:top-8">
              <h2 id="activity" className="font-display text-lg font-bold">Recent activity</h2>
              <Card>
                {!d.activity.length ? <p className="text-sm text-slate">Quiet week so far. Registrations, check-ins and new sign-ups will appear here.</p> : (
                  <ol className="space-y-3">
                    {d.activity.map((a, i) => {
                      const Icon = ACTIVITY_ICON[a.kind];
                      return (
                        <li key={i} className="flex gap-3">
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-mist text-link" aria-hidden><Icon className="size-4" /></span>
                          <Link href={a.href} className="min-w-0 text-sm hover:underline">
                            <span className="block">{a.text}</span>
                            <span className="block text-xs text-slate">{timeAgo(a.at)}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </Card>
            </section>
          </div>
        </>
      ))}

      <section aria-labelledby="tools" className="space-y-2">
        <h2 id="tools" className="font-display text-lg font-bold">Tools</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {can(me, "approve") && <Tool href="/leader/approvals" Icon={UserCheck} title="Membership requests" />}
          {can(me, "moderate") && <Tool href="/leader/moderation" Icon={ShieldCheck} title="Reports and moderation" />}
          {runsEvents && <Tool href="/leader/analytics" Icon={BarChart3} title="Analytics" />}
          {runsEvents && <Tool href="/leader/newcomers" Icon={Sprout} title="Newcomers and buddies" />}
          {runsEvents && <Tool href="/leader/service" Icon={HeartHandshake} title="Service hours" />}
          {runsEvents && <Tool href="/leader/listings" Icon={Store} title="Businesses and mentors" />}
        </div>
      </section>

      {runsEvents && !!recent.length && (
        <section aria-labelledby="past" className="space-y-2">
          <h2 id="past" className="font-display text-lg font-bold">Recent events</h2>
          <div className="surface-card overflow-x-auto rounded-[var(--radius-card)]">
            <table className="w-full min-w-[28rem] text-sm">
              <thead><tr className="text-left text-slate">
                <th className="p-3 font-semibold">Event</th><th className="p-3 text-right font-semibold">Registered</th>
                <th className="p-3 text-right font-semibold">Checked in</th><th className="p-3 text-right font-semibold">Turnout</th>
              </tr></thead>
              <tbody>
                {recent.map((e) => (
                  <tr key={e.id} className="border-t border-line">
                    <td className="p-3"><Link href={`/leader/events/${e.id}`} className="font-semibold hover:underline">{e.title}</Link><span className="block text-xs text-slate">{eventWhen(e.starts_at)}</span></td>
                    <td className="p-3 text-right tabular-nums">{e.confirmed}</td>
                    <td className="p-3 text-right tabular-nums">{e.checked_in}</td>
                    <td className="p-3 text-right tabular-nums">{e.confirmed ? `${Math.round((e.checked_in / e.confirmed) * 100)}%` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

const ANNOUNCE_FEEDS = [["ward", "Ward"], ["gathering_place", "Gathering place"], ["stake", "Stake"]] as const;

/** "New announcement" with a small menu of the feeds this leader can announce in. */
function AnnounceMenu({ me }: { me: Me | null }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const reach = announceTo(me);
  const feeds = ANNOUNCE_FEEDS.filter(([k]) => reach[k]);
  if (!feeds.length) return null;
  return (
    <div ref={wrap} className="relative">
      <Button type="button" variant="secondary" size="sm" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Megaphone className="size-4" aria-hidden /> New announcement <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </Button>
      {open && (
        <ul className="absolute left-0 z-20 mt-1 w-56 overflow-hidden rounded-xl bg-surface py-1 shadow-lg ring-1 ring-line">
          {feeds.map(([k, label]) => (
            <li key={k}>
              <Link href={`/?announce=${k}`} onClick={() => setOpen(false)} className="flex min-h-11 items-center px-4 text-sm font-semibold text-ink hover:bg-mist">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
