"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button, Card, inputClass, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { fromLocalInput, toLocalInput } from "@/lib/format";
import type { Event } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Item = { id?: string; starts_at: string; ends_at: string | null; title: string; speaker: string; room: string };

// Ghana is UTC+0 all year, so UTC times are local times (same convention as eventWhen).
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** The programme on the event page; renders nothing when there is none. */
export function AgendaView({ eventId }: { eventId: string }) {
  const agenda = useLoad<Item[]>(`agenda-${eventId}`, () => api(`/api/events/${eventId}/agenda/`), true);
  const items = agenda.data ?? [];
  if (!items.length) return null;
  const days = [...new Set(items.map((i) => day(i.starts_at)))];
  return (
    <Card as="section" className="space-y-3">
      <h2 className="font-display text-lg font-bold">Programme</h2>
      {days.map((d) => (
        <div key={d} className="space-y-1">
          {days.length > 1 && <h3 className="text-sm font-bold uppercase tracking-wide text-orange-deep">{d}</h3>}
          <ol className="divide-y divide-line">
            {items.filter((i) => day(i.starts_at) === d).map((i) => (
              <li key={i.id} className="flex gap-3 py-2">
                <span className="w-24 shrink-0 font-semibold tabular-nums">{time(i.starts_at)}{i.ends_at && `–${time(i.ends_at)}`}</span>
                <span className="min-w-0">
                  <span className="block font-semibold">{i.title}</span>
                  {(i.speaker || i.room) && <span className="block text-sm text-slate">{[i.speaker, i.room].filter(Boolean).join(" · ")}</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </Card>
  );
}

type Row = { starts_at: string; ends_at: string; title: string; speaker: string; room: string };
const blank = (at: string): Row => ({ starts_at: at, ends_at: "", title: "", speaker: "", room: "" });

/** Leader editor: the whole programme is saved at once. */
export function AgendaEditor({ event }: { event: Event }) {
  const agenda = useLoad<Item[]>(`agenda-${event.id}`, () => api(`/api/events/${event.id}/agenda/`));
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<{ tone: "info" | "warn"; text: string }>();
  const [busy, setBusy] = useState(false);
  if (!agenda.data) return null;
  const list = rows ?? agenda.data.map((i) => ({ starts_at: toLocalInput(i.starts_at), ends_at: toLocalInput(i.ends_at), title: i.title, speaker: i.speaker, room: i.room }));
  const set = (n: number, k: keyof Row, v: string) => setRows(list.map((r, i) => (i === n ? { ...r, [k]: v } : r)));

  async function save() {
    setBusy(true);
    setMsg(undefined);
    try {
      const body = list.filter((r) => r.title.trim()).map((r) => ({ ...r, starts_at: fromLocalInput(r.starts_at), ends_at: fromLocalInput(r.ends_at) }));
      await api(`/api/events/${event.id}/agenda/`, { method: "PUT", body });
      setRows(null);
      agenda.reload();
      setMsg({ tone: "info", text: "Programme saved." });
    } catch (err) {
      setMsg({ tone: "warn", text: err instanceof ApiError ? err.message : "Couldn't save the programme." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2">
      <h2 className="font-display text-lg font-bold">Programme</h2>
      <p className="text-sm text-slate">Sessions, workshops and meals. Useful for conferences and multi-day events.</p>
      {list.map((r, n) => (
        <Card key={n} className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm font-semibold">Starts<input type="datetime-local" required className={`${inputClass} mt-1`} value={r.starts_at} onChange={(e) => set(n, "starts_at", e.target.value)} /></label>
            <label className="text-sm font-semibold">Ends (optional)<input type="datetime-local" className={`${inputClass} mt-1`} value={r.ends_at} onChange={(e) => set(n, "ends_at", e.target.value)} /></label>
          </div>
          <label className="block text-sm font-semibold">Session<input maxLength={120} className={`${inputClass} mt-1`} value={r.title} onChange={(e) => set(n, "title", e.target.value)} /></label>
          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <label className="text-sm font-semibold">Speaker<input maxLength={120} className={`${inputClass} mt-1`} value={r.speaker} onChange={(e) => set(n, "speaker", e.target.value)} /></label>
            <label className="text-sm font-semibold">Room<input maxLength={80} className={`${inputClass} mt-1`} value={r.room} onChange={(e) => set(n, "room", e.target.value)} /></label>
            <button type="button" onClick={() => setRows(list.filter((_, i) => i !== n))} className="grid size-11 place-items-center rounded-full text-slate hover:bg-mist" aria-label={`Remove ${r.title || "session"}`}><Trash2 className="size-5" /></button>
          </div>
        </Card>
      ))}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="ghost" onClick={() => setRows([...list, blank(list.at(-1)?.starts_at ?? toLocalInput(event.starts_at))])}><Plus className="size-4" aria-hidden /> Add session</Button>
        {(rows || list.length > 0) && <Button type="button" busy={busy} onClick={save}>Save programme</Button>}
      </div>
    </section>
  );
}
