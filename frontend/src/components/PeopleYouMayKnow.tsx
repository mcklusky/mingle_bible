"use client";

import { Check, ChevronRight, UserPlus, Users, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { Avatar } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { Person, UUID } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Suggestion = Person & { mutual: number; reason: string; mutual_people: Person[] };

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
}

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
      <section aria-labelledby="pymk" className="surface-gloss rounded-[var(--radius-card)] py-4">
        <h2 id="pymk" className="flex items-center gap-2 px-4 font-semibold">
          <Users className="size-5 text-slate" aria-hidden /> People you may know
        </h2>
        {error && <p role="alert" className="mx-4 mt-2 text-sm text-slate">{error}</p>}
        <div className="relative mt-3">
          <ul ref={row} className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto scroll-smooth px-4 pb-1">
            {people.map((p) => {
              const requested = sent.has(p.id);
              return (
                <li key={p.id} className="w-40 shrink-0 snap-start overflow-hidden rounded-xl bg-surface ring-1 ring-line sm:w-44">
                  <div className="relative aspect-[5/6] bg-mist">
                    {p.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- resized WebP from the API
                      <img src={p.photo} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      <span aria-hidden className="grid size-full place-items-center bg-gradient-to-br from-navy to-navy-soft font-display text-4xl font-extrabold text-white">
                        {initials(p.display_name)}
                      </span>
                    )}
                    <button type="button" onClick={() => dismiss(p.id)} aria-label={`Hide ${p.display_name}`}
                      className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-black/55 text-white hover:bg-black/75">
                      <X className="size-4" aria-hidden />
                    </button>
                  </div>
                  <div className="space-y-2 p-3">
                    <p className="truncate font-semibold">{p.display_name}</p>
                    <p className="flex min-h-5 items-center gap-1.5 truncate text-xs text-slate">
                      {!!p.mutual_people.length && (
                        <span className="flex shrink-0 -space-x-1.5" aria-hidden>
                          {p.mutual_people.map((m) => <span key={m.id} className="rounded-full ring-2 ring-surface"><Avatar name={m.display_name} photo={m.photo} size={16} /></span>)}
                        </span>
                      )}
                      <span className="truncate">{p.reason}</span>
                    </p>
                    <button type="button" onClick={() => connect(p.id)} disabled={requested}
                      className={`flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors ${requested ? "bg-mist text-slate" : "bg-link/15 text-link hover:bg-link/25"}`}>
                      {requested ? <><Check className="size-4" aria-hidden /> Requested</> : <><UserPlus className="size-4" aria-hidden /> Connect</>}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {people.length > 3 && (
            <button type="button" aria-label="More people" onClick={() => row.current?.scrollBy({ left: 360, behavior: "smooth" })}
              className="absolute right-3 top-[38%] hidden size-11 place-items-center rounded-full bg-surface/90 text-ink shadow-lg ring-1 ring-line hover:bg-mist md:grid">
              <ChevronRight className="size-6" aria-hidden />
            </button>
          )}
        </div>
        <Link href="/messages?tab=people" className="mt-2 block py-2 text-center text-sm font-semibold text-link hover:text-fb">See all</Link>
      </section>
    </li>
  );
}
