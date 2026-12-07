"use client";

import {
  Activity, ArrowDownRight, ArrowUpRight, BarChart3, CalendarPlus, CheckCircle2, ChevronRight, HeartHandshake, Pencil, ScanLine,
  ShieldCheck, Sprout, Store, UserCheck, UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useAuth } from "@/components/Providers";
import { Button, Card, EmptyState, ErrorState, LinkButton, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { eventWhen, KIND_LABEL, timeAgo } from "@/lib/format";
import { can } from "@/lib/roles";
import type { EventKind, ManagedEvent } from "@/lib/types";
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

function StatCard({ label, trend }: { label: string; trend: Trend }) {
  const diff = trend.now - trend.before;
  const Arrow = diff >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <Card className="space-y-1">
      <p className="text-sm text-slate">{label}</p>
      <p className="font-display text-3xl font-extrabold tabular-nums">{trend.now}</p>
      <p className={`flex items-center gap-1 text-xs font-semibold ${diff > 0 ? "text-emerald-300" : diff < 0 ? "text-orange-deep" : "text-slate"}`}>
        {diff !== 0 && <Arrow className="size-3.5" aria-hidden />}
        {diff === 0 ? "Same as last week" : `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than last week`}
      </p>
    </Card>
  );
}

/** Upcoming event with fill bar and quick edits (capacity, publish, cancel) without leaving the dashboard. */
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

  return (
    <Card as="li" className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-orange-deep">{KIND_LABEL[e.kind]}{e.status === "draft" && " · Draft"}</p>
          <Link href={`/leader/events/${e.id}`} className="block truncate font-display text-lg font-bold hover:underline">{e.title}</Link>
          <p className="text-sm text-slate">{eventWhen(e.starts_at)}</p>
        </div>
        <div className="flex shrink-0">
          <Link href={`/leader/events/${e.id}/scan`} className="grid size-11 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink" aria-label={`Scan check-ins for ${e.title}`}><ScanLine className="size-5" /></Link>
          <Link href={`/leader/events/${e.id}/edit`} className="grid size-11 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink" aria-label={`Edit ${e.title}`}><Pencil className="size-5" /></Link>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span><strong className="tabular-nums">{e.confirmed}</strong>{e.capacity ? ` of ${e.capacity}` : ""} going</span>
          <span className="text-slate">
            {[e.waiting && `${e.waiting} waiting for you`, e.waitlist && `${e.waitlist} on waitlist`].filter(Boolean).join(", ") || "No one waiting"}
          </span>
        </div>
        {fill !== null && (
          <div className="h-2 overflow-hidden rounded-full bg-mist" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={fill} aria-label={`${fill}% full`}>
            <div className={`h-full rounded-full ${fill >= 100 ? "bg-orange" : "bg-data"}`} style={{ width: `${fill}%` }} />
          </div>
        )}
      </div>

      {editing ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(x) => { x.preventDefault(); run("cap", () => api(`/api/events/${e.id}/`, { method: "PATCH", body: { capacity: capacity ? Number(capacity) : null } })); }}>
          <label className="text-sm font-semibold">Places
            <input type="number" min={1} inputMode="numeric" value={capacity} onChange={(x) => setCapacity(x.target.value)} placeholder="No limit"
              className="mt-1 block min-h-11 w-28 rounded-xl border border-line bg-canvas/70 px-3 text-ink focus:border-orange focus:outline-none focus:ring-0 focus-visible:outline-none" />
          </label>
          <Button type="submit" busy={busy === "cap"}>Save</Button>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" className="min-h-11 px-4 text-sm" onClick={() => setEditing(true)}>Change places</Button>
          {e.status === "draft" && (
            <Button className="min-h-11 px-4 text-sm" busy={busy === "pub"} onClick={() => run("pub", () => api(`/api/events/${e.id}/`, { method: "PATCH", body: { status: "published" } }))}>Publish</Button>
          )}
          <Button variant="danger" className="min-h-11 px-4 text-sm" busy={busy === "cancel"}
            onClick={() => { if (confirm(`Cancel ${e.title}? Everyone registered will be told.`)) run("cancel", () => api(`/api/events/${e.id}/cancel/`, { method: "POST" })); }}>
            Cancel event
          </Button>
        </div>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
    </Card>
  );
}

function Tool({ href, Icon, title }: { href: string; Icon: typeof UserCheck; title: string }) {
  return (
    <Link href={href} className="flex min-h-14 items-center gap-3 rounded-2xl bg-surface px-4 py-3 font-semibold shadow-card ring-1 ring-white/5 hover:bg-mist">
      <span className="grid size-9 place-items-center rounded-xl bg-navy text-white gloss-navy" aria-hidden><Icon className="size-4.5" /></span>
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
      <PageTitle action={runsEvents && <LinkButton href="/leader/events/new"><CalendarPlus className="size-4" aria-hidden /> New event</LinkButton>}>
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
                      <Link href={a.href} className="flex h-full flex-col gap-2 rounded-[var(--radius-card)] bg-surface p-4 shadow-card ring-1 ring-orange/40 transition hover:bg-mist">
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
              <span>Nothing waiting: {attention.filter((a) => !a.count).map((a) => a.label.toLowerCase()).join(", ")}.</span>
            </p>}
          </section>

          <section aria-labelledby="week" className="space-y-2">
            <h2 id="week" className="font-display text-lg font-bold">Last 7 days</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <StatCard label="Registrations" trend={d.week.registrations} />
              <StatCard label="Check-ins" trend={d.week.checkins} />
              <StatCard label="New sign-ups" trend={d.week.signups} />
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
            <section id="events" aria-labelledby="upcoming" className="scroll-mt-20 space-y-2">
              <h2 id="upcoming" className="font-display text-lg font-bold">Upcoming events</h2>
              {!d.upcoming.length ? (
                <EmptyState icon={<CalendarPlus className="size-8" />} title="Nothing scheduled" body="Create an event and you'll manage it from here."
                  action={<LinkButton href="/leader/events/new">Create an event</LinkButton>} />
              ) : (
                <ul className="space-y-3">{d.upcoming.map((e) => <EventRow key={e.id} e={e} onChanged={() => { dash.reload(); past.reload(); }} />)}</ul>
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
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-mist text-orange-deep" aria-hidden><Icon className="size-4" /></span>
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
          <div className="overflow-x-auto rounded-[var(--radius-card)] bg-surface shadow-card ring-1 ring-white/5">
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
