"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import { useId } from "react";

/** One settings group: a titled card. Rows inside use `divide-y` so the page reads as one surface, not many boxes. */
export function Section({ title, icon: Icon, children, flush = false, tone = "default" }: {
  title: string; icon: LucideIcon; children: React.ReactNode; flush?: boolean; tone?: "default" | "danger";
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`surface-card overflow-hidden rounded-2xl ${tone === "danger" ? "ring-1 ring-red-300/40" : ""}`}>
      <h2 id={id} className="flex items-center gap-2 border-b border-line px-4 py-3 font-display text-[15px] font-bold">
        <Icon className={`size-4 ${tone === "danger" ? "text-red-300" : "text-orange-deep"}`} aria-hidden /> {title}
      </h2>
      <div className={flush ? "divide-y divide-line" : "p-4"}>{children}</div>
    </section>
  );
}

/** A labelled on/off switch row. */
export function SwitchRow({ label, hint, checked, disabled, onChange }: {
  label: string; hint?: React.ReactNode; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-sm font-semibold">{label}</label>
        {hint && <p id={`${id}-hint`} className="mt-0.5 text-[13px] leading-snug text-slate">{hint}</p>}
      </div>
      <button id={id} type="button" role="switch" aria-checked={checked} aria-describedby={hint ? `${id}-hint` : undefined}
        disabled={disabled} onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${checked ? "bg-orange" : "bg-line"}`}>
        <span className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`} aria-hidden />
      </button>
    </div>
  );
}

/** An account action row that opens its form in place. `status` shows a short line instead of the description. */
export function ActionRow({ icon: Icon, title, description, open, onToggle, children, status }: {
  icon: LucideIcon; title: string; description: string; open: boolean; onToggle: () => void; children?: React.ReactNode; status?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-mist/60">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-mist text-ink"><Icon className="size-4" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          <span className="block text-[13px] leading-snug text-slate">{status ?? description}</span>
        </span>
        <ChevronDown className={`size-4 shrink-0 text-slate transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && <div id={id} className="space-y-3 px-4 pb-4">{children}</div>}
    </div>
  );
}
