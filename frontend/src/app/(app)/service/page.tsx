"use client";

import { HeartHandshake } from "lucide-react";
import { useState } from "react";

import { Button, Card, EmptyState, ErrorState, Field, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { CountPage, Event } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Entry = { id: string; event: string | null; event_title: string | null; date: string; hours: string; description: string; status: "pending" | "approved" | "rejected" };

const STATUS = { pending: "Waiting for a leader", approved: "Approved", rejected: "Not approved" };

export default function ServicePage() {
  const mine = useLoad<{ approved_total: string; entries: Entry[] }>("service-hours", () => api("/api/service-hours/"));
  const projects = useLoad<CountPage<Event>>("service-projects", () => {
    // Projects from the last 60 days that I registered for (the list otherwise shows only upcoming ones).
    const from = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10);
    return api(`/api/events/?kind=service&mine=1&from=${from}`);
  });
  const [f, setF] = useState({ date: "", hours: "", description: "", event: "" });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);

  async function log(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api("/api/service-hours/", { body: { ...f, event: f.event || null } });
      setF({ date: "", hours: "", description: "", event: "" });
      mine.reload();
    } catch (err) {
      setErrors(err instanceof ApiError ? { date: err.field("date"), hours: err.field("hours"), description: err.field("description"), event: err.field("event"), form: err.message } : { form: "That didn't work." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageTitle>Service</PageTitle>
      <Card className="flex items-center gap-4">
        <HeartHandshake className="size-10 text-orange-deep" aria-hidden />
        <div>
          <p className="font-display text-3xl font-extrabold">{mine.data?.approved_total ?? "–"}</p>
          <p className="text-sm text-slate">hours of service approved</p>
        </div>
      </Card>

      <Card as="section">
        <form onSubmit={log} className="space-y-3">
          <h2 className="font-display text-lg font-bold">Log service hours</h2>
          <p className="text-sm text-slate">Hours at a service project you were checked in to are approved straight away. Other service waits for a leader.</p>
          {!!projects.data?.results.length && (
            <Field label="Service project (optional)" error={errors.event}>
              {(id) => (
                <select id={id} className={inputClass} value={f.event} onChange={(e) => setF({ ...f, event: e.target.value })}>
                  <option value="">Other service</option>
                  {projects.data!.results.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              )}
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" error={errors.date}>{(id) => <input id={id} type="date" required className={inputClass} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field>
            <Field label="Hours" error={errors.hours}>{(id) => <input id={id} type="number" required min={0.5} max={24} step={0.5} inputMode="decimal" className={inputClass} value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} />}</Field>
          </div>
          <Field label="What did you do?" error={errors.description}>{(id) => <input id={id} required maxLength={300} className={inputClass} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
          {errors.form && !errors.date && !errors.hours && !errors.description && !errors.event && <Notice tone="warn">{errors.form}</Notice>}
          <Button type="submit" full busy={busy}>Log hours</Button>
        </form>
      </Card>

      {mine.loading && !mine.data ? <Spinner /> : mine.error ? <ErrorState error={mine.error} onRetry={mine.reload} /> : !mine.data!.entries.length ? (
        <EmptyState icon={<HeartHandshake className="size-8" />} title="No service logged yet" body="Join a service project from Events, or log service you've given." />
      ) : (
        <ul className="space-y-2">
          {mine.data!.entries.map((e) => (
            <Card as="li" key={e.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{e.event_title ?? e.description}</p>
                <p className="text-sm text-slate">{new Date(e.date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} · {STATUS[e.status]}</p>
              </div>
              <span className="shrink-0 font-display text-lg font-bold">{Number(e.hours)} h</span>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
