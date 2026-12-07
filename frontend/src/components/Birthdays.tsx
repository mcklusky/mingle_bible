"use client";

import { Cake, Check } from "lucide-react";
import { useState } from "react";

import { Avatar, Card } from "@/components/ui";
import { api } from "@/lib/api";
import type { UUID } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Person = { id: UUID; name: string; photo: string | null; wished: boolean };
type Data = { mine: { wishes: string[] } | null; today: Person[] };

const COLORS = ["#f86800", "#86a2ea", "#4599ff", "#f7b928", "#ff5a6e", "#ffffff"];
// Fixed, spread-out positions so every render matches (no Math.random during render).
const PIECES = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100, delay: (i * 53) % 900, dur: 1600 + ((i * 71) % 1200), size: 6 + (i % 3) * 2,
  color: COLORS[i % COLORS.length], round: i % 4 === 0,
}));

function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden">
      {PIECES.map((p, i) => (
        <span key={i} className={`absolute -top-3 ${p.round ? "rounded-full" : "rounded-[2px]"}`}
          style={{
            left: `${p.left}%`, width: p.size, height: p.round ? p.size : p.size * 1.6, background: p.color, opacity: 0,
            animation: `confetti-fall ${p.dur}ms cubic-bezier(.25,.6,.4,1) ${p.delay}ms 2 both`,
          }} />
      ))}
    </div>
  );
}

function list(names: string[]) {
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} ${names.length === 3 ? "other" : "others"}`;
}

/** Home-page birthday card: confetti on your own birthday, and a one-tap wish for others at your gathering place. */
export function Birthdays({ firstName }: { firstName: string }) {
  const b = useLoad<Data>("birthdays", () => api("/api/birthdays/"));
  const [sent, setSent] = useState<Set<UUID>>(new Set());
  const [failed, setFailed] = useState<UUID | null>(null);
  if (!b.data || (!b.data.mine && !b.data.today.length)) return null;
  const { mine, today } = b.data;

  async function wish(id: UUID) {
    setFailed(null);
    setSent((s) => new Set(s).add(id));
    try {
      await api(`/api/birthdays/${id}/wish/`, { method: "POST" });
    } catch {
      setSent((s) => { const n = new Set(s); n.delete(id); return n; });
      setFailed(id);
    }
  }

  return (
    <div className="space-y-3">
      {mine && (
        <section className="relative overflow-hidden rounded-[var(--radius-card)] bg-gradient-to-br from-navy to-navy-soft p-5 text-white" aria-labelledby="bday-me">
          <Confetti />
          <p className="text-4xl" aria-hidden>🎂</p>
          <h2 id="bday-me" className="mt-2 font-display text-2xl font-extrabold">Happy birthday, {firstName}!</h2>
          <p className="mt-1 text-sm text-white/85">
            {mine.wishes.length ? `${list(mine.wishes)} sent you birthday wishes.` : "Your gathering place is celebrating you today."}
          </p>
        </section>
      )}
      {!!today.length && (
        <Card as="section">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Cake className="size-5 text-spark-text" aria-hidden /> Birthdays today
          </h2>
          <ul className="mt-3 space-y-2">
            {today.map((p) => {
              const done = p.wished || sent.has(p.id);
              return (
                <li key={p.id} className="flex items-center gap-3">
                  <Avatar name={p.name} photo={p.photo} size={40} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                  <button type="button" disabled={done} onClick={() => wish(p.id)} aria-label={done ? `You wished ${p.name} a happy birthday` : `Wish ${p.name} a happy birthday`}
                    className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors ${done ? "bg-mist text-slate" : "bg-spark text-on-spark hover:brightness-110"}`}>
                    {done ? <><Check className="size-4" aria-hidden /> Wished</> : <><span aria-hidden>🎉</span> Wish<span className="hidden sm:inline"> happy birthday</span></>}
                  </button>
                  {failed === p.id && <span role="alert" className="sr-only">That didn&apos;t send. Try again.</span>}
                </li>
              );
            })}
          </ul>
          {failed && <p className="mt-2 text-sm text-slate" aria-hidden>That didn&apos;t send. Try again.</p>}
        </Card>
      )}
    </div>
  );
}
