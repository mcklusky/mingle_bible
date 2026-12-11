"use client";

import { ChevronLeft, Download, Pencil, ScanLine } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { AgendaEditor } from "@/components/Agenda";
import { Button, Card, Chip, ErrorState, LinkButton, Notice, Spinner } from "@/components/ui";
import { api, ApiError, download } from "@/lib/api";
import { eventWhen } from "@/lib/format";
import type { Event, EventReport, Registration, RegistrationStatus } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const FILTERS: { label: string; status?: RegistrationStatus }[] = [
  { label: "All" }, { label: "Waiting", status: "pending" }, { label: "Going", status: "confirmed" }, { label: "Waitlist", status: "waitlist" },
];

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl bg-mist p-3 text-center">
      <p className="font-display text-2xl font-extrabold text-ink">{value}</p>
      <p className="text-xs text-slate">{label}</p>
    </div>
  );
}

function ReportBar({ label, value, total, color = "bg-navy" }: { label: string; value: number; total: number; color?: string }) {
  const scale = Math.max(total, value, 1);
  const width = Math.min(100, Math.round((value / scale) * 100));
  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="shrink-0 font-semibold tabular-nums">{value}{total > 0 ? ` / ${total}` : ""}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-mist" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={scale} aria-valuenow={Math.min(value, scale)}>
        <div className={`h-full rounded-full ${color}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

export default function ManageEventPage() {
  const { id } = useParams<{ id: string }>();
  const [filter, setFilter] = useState<RegistrationStatus | undefined>();
  const ev = useLoad<Event>(`ev-${id}`, () => api(`/api/events/${id}/`));
  const report = useLoad<EventReport>(`report-${id}`, () => api(`/api/events/${id}/report/`));
  const regs = useLoad<Registration[]>(`regs-${id}-${filter}`, () => api(`/api/events/${id}/registrations/${filter ? `?status=${filter}` : ""}`));
  const [msg, setMsg] = useState<{ tone: "info" | "warn"; text: string }>();
  const [busy, setBusy] = useState<string>();

  if ((ev.loading && !ev.data) || (report.loading && !report.data)) return <Spinner />;
  if (ev.error || report.error) return <ErrorState error={(ev.error ?? report.error)!} onRetry={() => { ev.reload(); report.reload(); }} />;
  const e = ev.data!;
  const r = report.data!;

  async function run(key: string, work: () => Promise<unknown>, done?: string) {
    setBusy(key);
    setMsg(undefined);
    try {
      await work();
      if (done) setMsg({ tone: "info", text: done });
      ev.reload(); report.reload(); regs.reload();
    } catch (err) {
      setMsg({ tone: "warn", text: err instanceof ApiError ? err.message : "That didn't work." });
    } finally {
      setBusy(undefined);
    }
  }

  const decide = (reg: Registration, approve: boolean) =>
    run(reg.id, () => api(`/api/events/${id}/registrations/${reg.id}/decision/`, { body: { approve } }));
  const pay = (reg: Registration, action: "confirm" | "reject" | "cash") =>
    run(reg.id, () => api(`/api/events/${id}/registrations/${reg.id}/payment/`, { body: { action } }));
  const cancel = () => {
    if (confirm(`Cancel ${e.title}? Everyone registered will be told.`)) run("cancel", () => api(`/api/events/${id}/cancel/`, { method: "POST" }), "Event cancelled.");
  };
  const exportCsv = () => run("csv", () => download(`/api/events/${id}/export/`, `attendance-${e.starts_at.slice(0, 10)}.csv`));
  const exportXlsx = () => run("xlsx", () => download(`/api/events/${id}/export-xlsx/`, `attendance-${e.starts_at.slice(0, 10)}.xlsx`));
  const editable = e.status === "draft" || e.status === "published";

  return (
    <div className="space-y-4">
      <Link href="/leader" className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> Leader tools
      </Link>
      <Card className="space-y-1">
        <h1 className="font-display text-2xl font-extrabold">{e.title}</h1>
        <p className="text-sm text-slate">{eventWhen(e.starts_at, e.ends_at)} · {e.venue_name || e.gathering_place_name}</p>
        {e.status !== "published" && <p className="text-sm font-semibold text-orange-deep">{e.status === "draft" ? "Draft: only leaders can see it." : `This event is ${e.status}.`}</p>}
        <Link href={`/events/${e.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline">See what members see</Link>
      </Card>

      {e.status === "published" && <LinkButton href={`/leader/events/${id}/scan`} className="w-full"><ScanLine className="size-5" aria-hidden /> Check people in</LinkButton>}

      <section aria-labelledby="numbers" className="space-y-2">
        <h2 id="numbers" className="font-display text-lg font-bold">Numbers</h2>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Going" value={r.registrations.confirmed} />
          <Stat label="Checked in" value={r.checked_in.total} />
          <Stat label="Attendance" value={r.attendance_rate === null ? "–" : `${Math.round(r.attendance_rate * 100)}%`} />
          <Stat label="Members" value={r.confirmed.members} />
          <Stat label="Friends" value={r.confirmed.friends} />
          <Stat label="Waiting" value={r.registrations.pending + r.registrations.waitlist} />
        </div>
        <Card className="space-y-4">
          <h3 className="font-semibold">Registration status</h3>
          <div className="space-y-3">
            {([
              ["Going", r.registrations.confirmed, "bg-green-700"],
              ["Pending approval", r.registrations.pending, "bg-orange"],
              ["Waitlist", r.registrations.waitlist, "bg-navy"],
              ["Cancelled", r.registrations.cancelled, "bg-slate"],
              ["Declined", r.registrations.rejected, "bg-red-700"],
            ] as const).map(([label, value, color]) => (
              <ReportBar key={label} label={label} value={value} total={Object.values(r.registrations).reduce((sum, n) => sum + n, 0)} color={color} />
            ))}
          </div>
          <h3 className="font-semibold">Attendance by type</h3>
          <div className="space-y-3">
            <ReportBar label="Members checked in / confirmed" value={r.checked_in.members} total={r.confirmed.members} color="bg-green-700" />
            <ReportBar label="Friends checked in / confirmed" value={r.checked_in.friends} total={r.confirmed.friends} color="bg-orange" />
          </div>
          <p className="text-xs text-slate">Check-ins include walk-ins registered at the door.</p>
        </Card>
        {r.by_ward.length > 0 && (
          <table className="w-full overflow-hidden rounded-2xl bg-surface text-sm">
            <caption className="sr-only">Attendance by ward</caption>
            <thead className="bg-mist text-left text-slate"><tr><th className="p-2 font-semibold">Ward</th><th className="p-2 font-semibold">Going</th><th className="p-2 font-semibold">In</th></tr></thead>
            <tbody>
              {r.by_ward.map((w) => (
                <tr key={w.ward ?? "friends"} className="border-t border-line"><td className="p-2">{w.ward ?? "Friends"}</td><td className="p-2">{w.confirmed}</td><td className="p-2">{w.checked_in}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <AgendaEditor event={e} />

      <section aria-labelledby="people" className="space-y-3">
        <h2 id="people" className="font-display text-lg font-bold">People</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter registrations">
          {FILTERS.map((f) => <Chip key={f.label} active={filter === f.status} onClick={() => setFilter(f.status)}>{f.label}</Chip>)}
        </div>
        {regs.loading && !regs.data ? <Spinner /> : regs.error ? <ErrorState error={regs.error} onRetry={regs.reload} /> : !regs.data?.length ? (
          <p className="text-sm text-slate">No one here yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-[var(--radius-card)] bg-surface">
            {regs.data.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{g.name}</p>
                  <p className="text-xs text-slate">
                    {g.membership_type === "friend" ? "Friend" : g.ward} · {g.status}{g.checked_in_at ? " · checked in" : ""}{g.pickup_point ? ` · pickup: ${g.pickup_point}` : ""}{g.phone ? ` · ${g.phone}` : ""}
                  </p>
                  {e.price && (
                    <p className={`text-xs font-semibold ${g.payment_status === "confirmed" ? "text-ink" : "text-orange-deep"}`}>
                      {g.payment_status === "confirmed" ? `Paid (${g.payment_method === "cash" ? "cash" : `MoMo ${g.payment_reference}`})`
                        : g.payment_status === "submitted" ? `MoMo ID to check: ${g.payment_reference}`
                        : g.payment_status === "rejected" ? "Payment not matched" : "Not paid"}
                    </p>
                  )}
                </div>
                {e.price && g.payment_status !== "confirmed" && ["confirmed", "pending", "waitlist"].includes(g.status) && (
                  <div className="flex gap-2">
                    {g.payment_status === "submitted" ? <>
                      <Button busy={busy === g.id} onClick={() => pay(g, "confirm")}>Confirm paid</Button>
                      <Button variant="ghost" disabled={busy === g.id} onClick={() => pay(g, "reject")}>Not received</Button>
                    </> : <Button variant="ghost" busy={busy === g.id} onClick={() => pay(g, "cash")}>Paid cash</Button>}
                  </div>
                )}
                {g.status === "pending" && (
                  <div className="flex gap-2">
                    <Button busy={busy === g.id} onClick={() => decide(g, true)}>Approve</Button>
                    <Button variant="ghost" disabled={busy === g.id} onClick={() => decide(g, false)}>Decline</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-2">
        <Button variant="ghost" busy={busy === "xlsx"} onClick={exportXlsx}><Download className="size-4" aria-hidden /> Download branded Excel</Button>
        <Button variant="ghost" busy={busy === "csv"} onClick={exportCsv}><Download className="size-4" aria-hidden /> Download attendance (CSV)</Button>
        {editable && <LinkButton variant="ghost" href={`/leader/events/${id}/edit`}><Pencil className="size-4" aria-hidden /> Edit event</LinkButton>}
        {editable && <Button variant="danger" busy={busy === "cancel"} onClick={cancel}>Cancel event</Button>}
      </div>
    </div>
  );
}
