"use client";

import { ErrorState, PageTitle, Spinner, StaleNotice } from "@/components/ui";
import { api } from "@/lib/api";
import { KIND_LABEL } from "@/lib/format";
import type { EventKind } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Month = { month: string; count: number };
type Data = {
  people: { members: number; friends: number; pending: number; active_90: number; active_90_pct: number };
  events_held_12m: number;
  events_by_kind_12m: { kind: EventKind; count: number }[];
  service_hours: string;
  classes_completed: number;
  signups_by_month: Month[];
  checkins_by_month: Month[];
  breakdown: { level: "stake" | "region"; rows: { name: string; members: number; friends: number; active_90: number }[] };
};

const monthLabel = (m: string, long = false) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "UTC" });

function Tile({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-[var(--radius-card)] bg-white p-4 shadow-[0_1px_2px_rgba(10,36,99,0.06)]">
      <p className="text-sm text-slate">{label}</p>
      <p className="font-display text-3xl font-extrabold tabular-nums">{value}</p>
      {note && <p className="text-xs text-slate">{note}</p>}
    </div>
  );
}

/** Single-series monthly columns. Title names the series; hover/focus shows the value; a table sits behind "Show numbers". */
function Columns({ title, data, unit }: { title: string; data: Month[]; unit: string }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const last = data.at(-1);
  return (
    <figure className="space-y-2 rounded-[var(--radius-card)] bg-white p-4 shadow-[0_1px_2px_rgba(10,36,99,0.06)]">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="font-display font-bold">{title}</span>
        {last && <span className="text-sm text-slate">This month: <strong className="text-navy">{last.count}</strong></span>}
      </figcaption>
      <div className="flex h-40 items-end gap-0.5 border-b border-line" aria-hidden>
        {data.map((d) => (
          <div key={d.month} className="group relative flex h-full flex-1 items-end justify-center">
            <div className="w-full max-w-8 rounded-t bg-navy transition-opacity group-hover:opacity-80" style={{ height: `${(d.count / max) * 100}%`, minHeight: d.count ? 2 : 0 }} />
            <span className="pointer-events-none absolute bottom-full mb-1 hidden whitespace-nowrap rounded bg-navy px-2 py-1 text-xs text-white group-hover:block">
              {monthLabel(d.month, true)}: {d.count} {unit}
            </span>
          </div>
        ))}
      </div>
      <div className="flex gap-0.5 text-[10px] text-slate" aria-hidden>
        {data.map((d, i) => <span key={d.month} className="flex-1 text-center">{i % 2 === data.length % 2 ? "" : monthLabel(d.month)}</span>)}
      </div>
      <details className="text-sm">
        <summary className="min-h-11 cursor-pointer content-center font-semibold text-navy">Show numbers</summary>
        <table className="w-full">
          <caption className="sr-only">{title} by month</caption>
          <thead><tr className="text-left text-slate"><th className="py-1 font-semibold">Month</th><th className="py-1 text-right font-semibold">{unit}</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.month} className="border-t border-line"><td className="py-1">{monthLabel(d.month, true)}</td><td className="py-1 text-right tabular-nums">{d.count}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

export default function AnalyticsPage() {
  const a = useLoad<Data>("analytics", () => api("/api/analytics/"), true);
  if (a.loading && !a.data) return <Spinner />;
  if (a.error && !a.data) return <ErrorState error={a.error} onRetry={a.reload} />;
  const d = a.data!;
  const p = d.people;
  return (
    <div className="space-y-5">
      <PageTitle>Analytics</PageTitle>
      <StaleNotice show={a.stale} />
      <p className="text-sm text-slate">Totals for the places your role covers. Counts only; no names.</p>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile label="Members" value={p.members} note={p.pending ? `${p.pending} waiting for approval` : undefined} />
        <Tile label="Friends" value={p.friends} />
        <Tile label="Came to something" value={`${p.active_90_pct}%`} note={`${p.active_90} people in the last 90 days`} />
        <Tile label="Events held" value={d.events_held_12m} note="last 12 months" />
        <Tile label="Service hours" value={d.service_hours} note="approved" />
        <Tile label="Classes completed" value={d.classes_completed} />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Columns title="Check-ins" data={d.checkins_by_month} unit="check-ins" />
        <Columns title="New sign-ups" data={d.signups_by_month} unit="sign-ups" />
      </div>
      {!!d.events_by_kind_12m.length && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">Events by type (12 months)</h2>
          <ul className="flex flex-wrap gap-2">
            {d.events_by_kind_12m.map((k) => <li key={k.kind} className="rounded-full bg-mist px-3 py-1 text-sm"><strong className="tabular-nums">{k.count}</strong> {KIND_LABEL[k.kind] ?? k.kind}</li>)}
          </ul>
        </section>
      )}
      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold">By {d.breakdown.level}</h2>
        <div className="overflow-x-auto rounded-[var(--radius-card)] bg-white">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-slate">
              <th className="p-3 font-semibold capitalize">{d.breakdown.level}</th>
              <th className="p-3 text-right font-semibold">Members</th>
              <th className="p-3 text-right font-semibold">Friends</th>
              <th className="p-3 text-right font-semibold">Active, 90 days</th>
            </tr></thead>
            <tbody>
              {d.breakdown.rows.map((r) => (
                <tr key={r.name} className="border-t border-line">
                  <td className="p-3 font-semibold">{r.name}</td>
                  <td className="p-3 text-right tabular-nums">{r.members}</td>
                  <td className="p-3 text-right tabular-nums">{r.friends}</td>
                  <td className="p-3 text-right tabular-nums">{r.active_90}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
