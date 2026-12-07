"use client";

import { BookOpenText, ExternalLink, Landmark, Search, Trash2, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { type Ancestor, FanChart, relation, years } from "@/components/FanChart";
import { useAuth } from "@/components/Providers";
import { Button, Card, ErrorState, Field, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

type Kind = "indexed" | "found" | "temple" | "story";
type Totals = Record<Kind, number>;
type Entry = { id: string; date: string; kind: Kind; count: number; note: string };
type Data = { ancestors: Ancestor[]; totals: Totals; temple_done: number; log: Entry[]; community: { name: string; month: Totals; members: number } | null };

const KINDS: { kind: Kind; label: string; one: string; Icon: typeof Search }[] = [
  { kind: "indexed", label: "Records indexed", one: "record indexed", Icon: Search },
  { kind: "found", label: "Ancestors found", one: "ancestor found", Icon: Users },
  { kind: "temple", label: "Names to the temple", one: "name to the temple", Icon: Landmark },
  { kind: "story", label: "Stories saved", one: "story saved", Icon: BookOpenText },
];
const SLOTS = 30; // positions 2–31

export default function FamilyPage() {
  const { me } = useAuth();
  const fam = useLoad<Data>("family", () => api("/api/family/"));
  const [editing, setEditing] = useState<number | null>(null);

  if (fam.loading && !fam.data) return <Spinner />;
  if (fam.error) return <ErrorState error={fam.error} onRetry={fam.reload} />;
  const d = fam.data!;
  const filled = d.ancestors.length;

  return (
    <div className="space-y-4">
      <PageTitle>Family history</PageTitle>

      <Card as="section" className="overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold">Your family tree</h2>
          <p className="text-sm text-slate">{filled} of {SLOTS} ancestors{d.temple_done ? ` · ${d.temple_done} with temple work done` : ""}</p>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-mist" aria-hidden>
          <div className={`h-full rounded-full transition-[width] duration-700 ${filled === SLOTS ? "bg-spark" : "bg-link"}`} style={{ width: `${(filled / SLOTS) * 100}%` }} />
        </div>
        <div className="-mx-2 mt-4 sm:mx-0">
          <FanChart me={(me?.first_name || me?.display_name || "You").split(" ")[0]} people={d.ancestors} onPick={setEditing} />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate">
          <span>Father&apos;s side left · Mother&apos;s side right · Tap a space to fill it in</span>
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-link/40" aria-hidden />Added</span>
            <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-spark/50" aria-hidden />Temple work done</span>
          </span>
        </div>
        <p className="mt-2 text-xs text-slate">Only you can see your tree.</p>
      </Card>

      <section aria-labelledby="work" className="space-y-3">
        <h2 id="work" className="font-display text-lg font-bold">Your family history work</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {KINDS.map(({ kind, label, Icon }) => (
            <Card key={kind} className="!p-4">
              <Icon className="size-5 text-link" aria-hidden />
              <p className="mt-2 font-display text-2xl font-extrabold tabular-nums">{d.totals[kind].toLocaleString()}</p>
              <p className="text-xs text-slate">{label}</p>
            </Card>
          ))}
        </div>
      </section>

      {d.community && <Community c={d.community} />}

      <LogForm onDone={fam.reload} />

      {!!d.log.length && (
        <ul className="space-y-2" aria-label="Recent work">
          {d.log.map((e) => {
            const k = KINDS.find((x) => x.kind === e.kind)!;
            return (
              <Card as="li" key={e.id} className="flex items-center gap-3">
                <k.Icon className="size-5 shrink-0 text-slate" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{e.count.toLocaleString()} {e.count === 1 ? k.one : k.label.toLowerCase()}</p>
                  <p className="truncate text-sm text-slate">
                    {new Date(e.date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}{e.note ? ` · ${e.note}` : ""}
                  </p>
                </div>
                <button type="button" aria-label="Remove this entry" className="grid size-10 place-items-center rounded-lg text-slate hover:bg-mist hover:text-ink"
                  onClick={() => api(`/api/family/log/${e.id}/`, { method: "DELETE" }).then(fam.reload, fam.reload)}>
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </Card>
            );
          })}
        </ul>
      )}

      <Card className="flex items-start gap-3">
        <ExternalLink className="mt-0.5 size-5 shrink-0 text-link" aria-hidden />
        <p className="text-sm text-slate">
          Search records, index and reserve temple names on{" "}
          <a href="https://www.familysearch.org" target="_blank" rel="noreferrer" className="font-semibold text-link hover:text-fb">FamilySearch</a>.
          Then log what you did here so your gathering place can celebrate with you.
        </p>
      </Card>

      {editing !== null && (
        <Editor position={editing} person={d.ancestors.find((a) => a.position === editing)}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); fam.reload(); }} />
      )}
    </div>
  );
}

function Community({ c }: { c: NonNullable<Data["community"]> }) {
  const total = KINDS.reduce((n, k) => n + c.month[k.kind], 0);
  const month = new Date().toLocaleDateString("en-GB", { month: "long" });
  return (
    <section className="rounded-[var(--radius-card)] bg-gradient-to-br from-navy to-navy-soft p-4 text-white">
      <h2 className="font-display text-lg font-bold">{c.name} in {month}</h2>
      {total ? (
        <>
          <p className="mt-1 text-sm text-white/80">{c.members} {c.members === 1 ? "member has" : "members have"} logged family history work this month.</p>
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {KINDS.map((k) => (
              <div key={k.kind}>
                <dt className="text-xs text-white/75">{k.label}</dt>
                <dd className="font-display text-2xl font-extrabold tabular-nums">{c.month[k.kind].toLocaleString()}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p className="mt-1 text-sm text-white/80">Nobody has logged any work yet this month. Be the first.</p>
      )}
    </section>
  );
}

function LogForm({ onDone }: { onDone: () => void }) {
  const today = new Date().toLocaleDateString("en-CA");
  const [f, setF] = useState({ kind: "indexed" as Kind, count: "", date: today, note: "" });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api("/api/family/", { body: f });
      setF({ ...f, count: "", note: "" });
      onDone();
    } catch (err) {
      setErrors(err instanceof ApiError ? { count: err.field("count"), date: err.field("date"), note: err.field("note"), form: err.message } : { form: "That didn't work." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section">
      <form onSubmit={submit} className="space-y-3">
        <h2 className="font-display text-lg font-bold">Log your work</h2>
        <fieldset>
          <legend className="sr-only">What did you do?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {KINDS.map(({ kind, label, Icon }) => (
              <label key={kind} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-semibold ring-1 ${f.kind === kind ? "bg-link/10 text-link ring-link/50" : "text-slate ring-line hover:text-ink"}`}>
                <input type="radio" name="kind" value={kind} checked={f.kind === kind} onChange={() => setF({ ...f, kind })} className="sr-only" />
                <Icon className="size-4 shrink-0" aria-hidden />{label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <Field label="How many?" error={errors.count}>{(id) => <input id={id} type="number" required min={1} max={5000} inputMode="numeric" className={inputClass} value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} />}</Field>
          <Field label="Date" error={errors.date}>{(id) => <input id={id} type="date" required max={today} className={inputClass} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field>
        </div>
        <Field label="Note (optional)" error={errors.note}>{(id) => <input id={id} maxLength={200} className={inputClass} placeholder="e.g. Ghana births, 1920s" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />}</Field>
        {errors.form && !errors.count && !errors.date && !errors.note && <Notice tone="warn">{errors.form}</Notice>}
        <Button type="submit" full busy={busy}>Log it</Button>
      </form>
    </Card>
  );
}

function Editor({ position, person, onClose, onSaved }: { position: number; person?: Ancestor; onClose: () => void; onSaved: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [f, setF] = useState({
    name: person?.name ?? "", birth_year: person?.birth_year?.toString() ?? "", death_year: person?.death_year?.toString() ?? "",
    place: person?.place ?? "", temple_done: person?.temple_done ?? false,
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api(`/api/family/ancestors/${position}/`, {
        method: "PUT", body: { ...f, birth_year: f.birth_year ? Number(f.birth_year) : null, death_year: f.death_year ? Number(f.death_year) : null },
      });
      onSaved();
    } catch (err) {
      setErrors(err instanceof ApiError ? { name: err.field("name"), birth_year: err.field("birth_year"), death_year: err.field("death_year"), place: err.field("place"), form: err.message } : { form: "That didn't save." });
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try { await api(`/api/family/ancestors/${position}/`, { method: "DELETE" }); onSaved(); } catch { setErrors({ form: "That didn't work. Try again." }); setBusy(false); }
  }

  const year = new Date().getFullYear();
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="anc-title"
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-[var(--radius-card)] bg-surface p-0 text-ink shadow-2xl ring-1 ring-line backdrop:bg-black/60 motion-safe:animate-[react-pop_180ms_ease-out]">
      <form onSubmit={save} className="space-y-3 p-5">
        <div>
          <p className="text-sm text-slate">{relation(position)}</p>
          <h2 id="anc-title" className="font-display text-xl font-bold">{person ? person.name : "Add a person"}</h2>
          {person && years(person) && <p className="text-sm text-slate">{years(person)}{person.place ? ` · ${person.place}` : ""}</p>}
        </div>
        <Field label="Full name" error={errors.name}>{(id) => <input id={id} required maxLength={120} autoFocus className={inputClass} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Born (year)" error={errors.birth_year}>{(id) => <input id={id} type="number" min={1000} max={year} inputMode="numeric" className={inputClass} value={f.birth_year} onChange={(e) => setF({ ...f, birth_year: e.target.value })} />}</Field>
          <Field label="Died (year)" error={errors.death_year}>{(id) => <input id={id} type="number" min={1000} max={year} inputMode="numeric" className={inputClass} value={f.death_year} onChange={(e) => setF({ ...f, death_year: e.target.value })} />}</Field>
        </div>
        <Field label="Hometown (optional)" error={errors.place}>{(id) => <input id={id} maxLength={120} className={inputClass} placeholder="e.g. Cape Coast" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} />}</Field>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
          <input type="checkbox" className="size-5 accent-[var(--color-spark)]" checked={f.temple_done} onChange={(e) => setF({ ...f, temple_done: e.target.checked })} />
          Their temple work is done
        </label>
        {errors.form && !errors.name && !errors.birth_year && !errors.death_year && !errors.place && <Notice tone="warn">{errors.form}</Notice>}
        <div className="flex gap-2 pt-1">
          <Button type="submit" full busy={busy}>Save</Button>
          <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>Cancel</Button>
        </div>
        {person && (
          <button type="button" onClick={remove} disabled={busy} className="w-full rounded-lg py-2 text-sm font-semibold text-slate hover:bg-mist hover:text-ink disabled:opacity-50">
            Remove from tree
          </button>
        )}
      </form>
    </dialog>
  );
}
