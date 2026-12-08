"use client";

import { Check, ChevronRight, UserPlus, Users, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { Avatar } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { Person, UUID } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Suggestion = Person & { mutual: number; reason: string; mutual_people: Person[] };

/** Facebook-style "People you may know" row for the home feed. Hidden when there's nobody to suggest. */
export function PeopleYouMayKnow() {
  const list = useLoad<Suggestion[]>("people-suggestions", () => api("/api/people/suggestions/"));
  const [gone, setGone] = useState<Set<UUID>>(new Set());
  const [sent, setSent] = useState<Set<UUID>>(new Set());
  const [error, setError] = useState<string>();
  const row = useRef<HTMLUListElement>(null);
  const people = (list.data ?? []).filter((p) => !gone.has(p.id));
  if (!people.length) return null;

  const hide = (id: UUID) => setGone((s) => new Set(s).add(id));

  async function connect(id: UUID) {
    setError(undefined);
    setSent((s) => new Set(s).add(id));
    try {
      await api("/api/connections/", { body: { user_id: id } });
    } catch (e) {
      setSent((s) => { const n = new Set(s); n.delete(id); return n; });
      setError(e instanceof ApiError ? e.message : "That request didn't send. Try again.");
    }
  }

  function dismiss(id: UUID) {
    hide(id);
    api(`/api/people/suggestions/${id}/dismiss/`, { method: "POST" }).catch(() => undefined); // best effort; it's only a hint
  }

  return (
    <li className="list-none">
      <section aria-labelledby="pymk" className="surface-card rounded-[var(--radius-card)] py-4">
        <h2 id="pymk" className="flex items-center gap-2 px-4 font-semibold">
          <Users className="size-5 text-slate" aria-hidden /> People you may know
        </h2>
        {error && <p role="alert" className="mx-4 mt-2 text-sm text-slate">{error}</p>}
        <div className="relative mt-3">
          <ul ref={row} className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto scroll-smooth px-4 pb-1">
            {people.map((p) => {
              const requested = sent.has(p.id);
              return (
                <li key={p.id} className="relative flex w-36 shrink-0 snap-start flex-col items-center rounded-xl bg-surface p-3 pt-4 text-center ring-1 ring-line">
                  <button type="button" onClick={() => dismiss(p.id)} aria-label={`Hide ${p.display_name}`}
                    className="absolute right-1 top-1 grid size-8 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink">
                    <X className="size-4" aria-hidden />
                  </button>
                  <Avatar name={p.display_name} photo={p.photo} size={56} />
                  <p className="mt-2 w-full truncate font-semibold">{p.display_name}</p>
                  <p className="flex min-h-5 w-full items-center justify-center gap-1.5 text-xs text-slate">
                    {!!p.mutual_people.length && (
                      <span className="flex shrink-0 -space-x-1.5" aria-hidden>
                        {p.mutual_people.map((m) => <span key={m.id} className="rounded-full ring-2 ring-surface"><Avatar name={m.display_name} photo={m.photo} size={16} /></span>)}
                      </span>
                    )}
                    <span className="truncate">{p.reason}</span>
                  </p>
                  <button type="button" onClick={() => connect(p.id)} disabled={requested}
                    className={`mt-2.5 flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors ${requested ? "bg-mist text-slate" : "bg-navy text-white hover:bg-navy-soft"}`}>
                    {requested ? <><Check className="size-4" aria-hidden /> Requested</> : <><UserPlus className="size-4" aria-hidden /> Connect</>}
                  </button>
                </li>
              );
            })}
          </ul>
          {people.length > 3 && (
            <button type="button" aria-label="More people" onClick={() => row.current?.scrollBy({ left: 360, behavior: "smooth" })}
              className="absolute right-3 top-1/2 hidden -translate-y-1/2 size-11 place-items-center rounded-full bg-surface/90 text-ink shadow-lg ring-1 ring-line hover:bg-mist md:grid">
              <ChevronRight className="size-6" aria-hidden />
            </button>
          )}
        </div>
        <Link href="/messages?tab=people" className="mt-2 block py-2 text-center text-sm font-semibold text-link hover:text-fb">See all</Link>
      </section>
    </li>
  );
}
