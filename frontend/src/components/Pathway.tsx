"use client";

import { Check, PartyPopper, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Card } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

export type PathwayData = {
  steps: { key: string; label: string; done: boolean }[];
  buddy: { id: string; name: string } | null;
  volunteer: boolean;
  welcoming: { id: string; name: string }[];
};

const HREF: Record<string, string> = { profile: "/profile", event: "/events", group: "/groups", devotional: "/events?kind=devotional", class: "/learn", learn: "/profile" };
const HIDE_KEY = "mb.pathway-hidden";

/** Welcome checklist on Home until every step is done (or the person hides it). */
export function PathwayCard() {
  const data = useLoad<PathwayData>("pathway", () => api("/api/pathway/"), true);
  const [hidden, setHidden] = useState(() => {
    try { return typeof window !== "undefined" && localStorage.getItem(HIDE_KEY) === "1"; } catch { return false; }
  });
  const steps = data.data?.steps ?? [];
  const done = steps.filter((s) => s.done).length;
  if (hidden || !steps.length) return null;

  function hide() {
    try { localStorage.setItem(HIDE_KEY, "1"); } catch { /* private mode */ }
    setHidden(true);
  }

  if (done === steps.length) {
    return (
      <Card as="section" className="flex items-start gap-3 ring-1 ring-spark/40">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-spark text-on-spark" aria-hidden><PartyPopper className="size-5" /></span>
        <div className="flex-1">
          <h2 className="font-display text-lg font-bold">Welcome path complete</h2>
          <p className="text-sm text-slate">You&apos;ve done every step. You belong here.</p>
        </div>
        <button type="button" onClick={hide} aria-label="Hide" className="grid size-11 place-items-center rounded-full text-slate hover:bg-mist"><X className="size-5" aria-hidden /></button>
      </Card>
    );
  }

  return (
    <Card as="section" className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold">Your welcome path</h2>
          <p className="text-sm text-slate">{done} of {steps.length} done{data.data?.buddy && <> · your buddy is <Link className="font-semibold text-ink underline" href={`/messages/${data.data.buddy.id}`}>{data.data.buddy.name}</Link></>}</p>
        </div>
        <button type="button" onClick={hide} className="grid size-11 place-items-center rounded-full text-slate hover:bg-mist" aria-label="Hide welcome path"><X className="size-5" /></button>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-mist" aria-hidden><div className="h-full bg-orange" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <ul className="space-y-1">
        {steps.map((s) => {
          // The route burns brightest at the current step: done is navy, next is orange, later is outlined.
          const current = s.key === steps.find((x) => !x.done)?.key;
          return (
            <li key={s.key} className="flex min-h-11 items-center gap-3">
              <span className={`grid size-6 shrink-0 place-items-center rounded-full ${s.done ? "bg-navy text-white" : current ? "border-2 border-orange" : "border-2 border-line"}`} aria-hidden>
                {s.done ? <Check className="size-4" /> : current && <span className="size-2 rounded-full bg-orange" />}
              </span>
              {s.done || !HREF[s.key] ? <span className={s.done ? "text-slate" : current ? "font-semibold" : ""}>{s.label}</span> : (
                <Link href={HREF[s.key]} className={`underline decoration-line underline-offset-4 hover:decoration-current ${current ? "font-semibold text-ink" : "text-ink"}`}>{s.label}</Link>
              )}
              {current && <span className="ml-auto rounded-full bg-orange/12 px-2 py-0.5 text-xs font-semibold text-orange-deep">Next</span>}
              <span className="sr-only">{s.done ? "(done)" : "(to do)"}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Profile switch: offer to welcome newcomers as a buddy. */
export function BuddyToggle() {
  const data = useLoad<PathwayData>("pathway", () => api("/api/pathway/"), true);
  const [busy, setBusy] = useState(false);
  if (!data.data) return null;
  const { volunteer, welcoming } = data.data;

  async function toggle() {
    setBusy(true);
    try {
      await api("/api/pathway/", { method: "PUT", body: { volunteer: !volunteer } });
      data.reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-2">
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input type="checkbox" className="size-5 accent-orange" checked={volunteer} disabled={busy} onChange={toggle} />
        Welcome newcomers as a buddy
      </label>
      <p className="text-sm text-slate">Leaders may pair you with someone new to say hello and sit with them at activities.</p>
      {!!welcoming.length && <p className="text-sm">You&apos;re welcoming: {welcoming.map((w, i) => <span key={w.id}>{i > 0 && ", "}<Link className="font-semibold underline" href={`/messages/${w.id}`}>{w.name}</Link></span>)}</p>}
    </Card>
  );
}
