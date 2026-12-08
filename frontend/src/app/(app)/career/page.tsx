"use client";

import { Briefcase, ExternalLink, Store, Trash2 } from "lucide-react";
import { useState } from "react";

import { useAuth } from "@/components/Providers";
import { Button, Card, Chip, EmptyState, ErrorState, Field, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { can } from "@/lib/roles";
import { useLoad } from "@/lib/useLoad";

const KINDS = { job: "Jobs", internship: "Internships", scholarship: "Scholarships", training: "Training", resource: "Resources" } as const;
type Kind = keyof typeof KINDS;
type Opportunity = { id: string; kind: Kind; title: string; organisation: string; description: string; link: string; location: string; closes_on: string | null; place: string; can_delete: boolean };
type Business = { id: string; name: string; category: string; description: string; location: string; contact_phone: string; website: string; status: string; owner_name: string };

const day = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function useForm<T extends Record<string, string>>(blank: T) {
  const [f, setF] = useState(blank);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent, send: () => Promise<unknown>, done: () => void) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await send();
      setF(blank);
      done();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }
  const bind = (k: keyof T) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value }) });
  return { f, bind, error, busy, submit };
}

function Opportunities() {
  const { me } = useAuth();
  const [kind, setKind] = useState<Kind | "">("");
  const list = useLoad<Opportunity[]>(`opportunities:${kind}`, () => api(`/api/opportunities/${kind ? `?kind=${kind}` : ""}`), true);
  const places = useLoad<{ gathering_places: { id: string; name: string }[] }>(can(me, "events") ? "event-options" : null, () => api("/api/events/audiences/"));
  const [open, setOpen] = useState(false);
  const form = useForm({ kind: "job", title: "", organisation: "", description: "", link: "", location: "", closes_on: "" });

  async function remove(id: string) {
    await api(`/api/opportunities/${id}/`, { method: "DELETE" });
    list.reload();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Chip active={!kind} onClick={() => setKind("")}>All</Chip>
        {(Object.keys(KINDS) as Kind[]).map((k) => <Chip key={k} active={kind === k} onClick={() => setKind(k)}>{KINDS[k]}</Chip>)}
      </div>
      {!!places.data?.gathering_places.length && (open ? (
        <Card as="section">
          <form className="space-y-3" onSubmit={(e) => form.submit(e, () => api("/api/opportunities/", {
            body: { ...form.f, closes_on: form.f.closes_on || null, gathering_place: places.data!.gathering_places[0].id },
          }), () => { setOpen(false); list.reload(); })}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">{(id) => <select id={id} className={inputClass} {...form.bind("kind")}>{(Object.keys(KINDS) as Kind[]).map((k) => <option key={k} value={k}>{KINDS[k].replace(/s$/, "")}</option>)}</select>}</Field>
              <Field label="Closes on (optional)">{(id) => <input id={id} type="date" className={inputClass} {...form.bind("closes_on")} />}</Field>
            </div>
            <Field label="Title">{(id) => <input id={id} required maxLength={120} className={inputClass} {...form.bind("title")} />}</Field>
            <Field label="Organisation (optional)">{(id) => <input id={id} maxLength={120} className={inputClass} {...form.bind("organisation")} />}</Field>
            <Field label="Details">{(id) => <textarea id={id} required rows={4} maxLength={3000} className={inputClass} {...form.bind("description")} />}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Link (optional)">{(id) => <input id={id} type="url" className={inputClass} placeholder="https://" {...form.bind("link")} />}</Field>
              <Field label="Location (optional)">{(id) => <input id={id} maxLength={120} className={inputClass} {...form.bind("location")} />}</Field>
            </div>
            {form.error && <Notice tone="warn">{form.error}</Notice>}
            <div className="flex gap-2">
              <Button type="submit" busy={form.busy}>Post</Button>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            </div>
          </form>
        </Card>
      ) : <Button variant="ghost" onClick={() => setOpen(true)}>Post an opportunity</Button>)}
      {list.loading && !list.data ? <Spinner /> : list.error && !list.data ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data!.length ? (
        <EmptyState icon={<Briefcase className="size-8" />} title="Nothing posted yet" body="Jobs, internships, scholarships and training your leaders share will show here." />
      ) : (
        <ul className="space-y-2">
          {list.data!.map((o) => (
            <Card as="li" key={o.id} className="space-y-1">
              <p className="text-xs font-bold text-orange-deep">{KINDS[o.kind].replace(/s$/, "")}{o.closes_on && ` · closes ${day(o.closes_on)}`}</p>
              <h3 className="font-display text-lg font-bold">{o.title}</h3>
              <p className="text-sm text-slate">{[o.organisation, o.location].filter(Boolean).join(" · ")}</p>
              <p className="whitespace-pre-line text-sm">{o.description}</p>
              <div className="flex items-center gap-3 pt-1">
                {o.link && <a href={o.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold text-ink underline">Open link <ExternalLink className="size-4" aria-hidden /></a>}
                {o.can_delete && <button type="button" onClick={() => remove(o.id)} className="ml-auto grid size-11 place-items-center rounded-full text-slate hover:bg-mist" aria-label={`Delete ${o.title}`}><Trash2 className="size-5" /></button>}
              </div>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}

function Businesses() {
  const [q, setQ] = useState("");
  const list = useLoad<{ results: Business[]; mine: Business[] }>(`businesses:${q}`, () => api(`/api/businesses/?q=${encodeURIComponent(q)}`), true);
  const [open, setOpen] = useState(false);
  const form = useForm({ name: "", category: "", description: "", location: "", contact_phone: "", website: "" });

  return (
    <div className="space-y-3">
      <input type="search" className={inputClass} placeholder="Search by name or category" aria-label="Search businesses" value={q} onChange={(e) => setQ(e.target.value)} />
      {!!list.data?.mine.length && (
        <Notice>Your listings: {list.data.mine.map((b) => `${b.name} (${b.status === "approved" ? "listed" : b.status === "pending" ? "waiting for a leader" : "not approved"})`).join(", ")}</Notice>
      )}
      {open ? (
        <Card as="section">
          <form className="space-y-3" onSubmit={(e) => form.submit(e, () => api("/api/businesses/", { body: form.f }), () => { setOpen(false); list.reload(); })}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Business name">{(id) => <input id={id} required maxLength={120} className={inputClass} {...form.bind("name")} />}</Field>
              <Field label="Category">{(id) => <input id={id} required maxLength={60} placeholder="Catering, Tailoring…" className={inputClass} {...form.bind("category")} />}</Field>
            </div>
            <Field label="What you offer">{(id) => <textarea id={id} required rows={3} maxLength={600} className={inputClass} {...form.bind("description")} />}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Location (optional)">{(id) => <input id={id} maxLength={120} className={inputClass} {...form.bind("location")} />}</Field>
              <Field label="Phone for customers (optional)">{(id) => <input id={id} type="tel" maxLength={20} className={inputClass} {...form.bind("contact_phone")} />}</Field>
            </div>
            <Field label="Website (optional)">{(id) => <input id={id} type="url" placeholder="https://" className={inputClass} {...form.bind("website")} />}</Field>
            {form.error && <Notice tone="warn">{form.error}</Notice>}
            <div className="flex gap-2">
              <Button type="submit" busy={form.busy}>Send for approval</Button>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            </div>
          </form>
        </Card>
      ) : <Button variant="ghost" onClick={() => setOpen(true)}>List my business</Button>}
      {list.loading && !list.data ? <Spinner /> : list.error && !list.data ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data!.results.length ? (
        <EmptyState icon={<Store className="size-8" />} title={q ? "No matches" : "No businesses listed yet"} body="Support YSA-owned businesses. Members can list theirs here." />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {list.data!.results.map((b) => (
            <Card as="li" key={b.id} className="space-y-1">
              <p className="text-xs font-bold text-orange-deep">{b.category}</p>
              <h3 className="font-display text-lg font-bold">{b.name}</h3>
              <p className="text-sm text-slate">{[b.owner_name, b.location].filter(Boolean).join(" · ")}</p>
              <p className="text-sm">{b.description}</p>
              <div className="flex flex-wrap gap-3 pt-1 font-semibold text-ink">
                {b.contact_phone && <a className="inline-flex min-h-11 items-center underline" href={`tel:${b.contact_phone}`}>Call {b.contact_phone}</a>}
                {b.website && <a className="inline-flex min-h-11 items-center underline" href={b.website} target="_blank" rel="noopener noreferrer">Website</a>}
              </div>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function CareerPage() {
  const [tab, setTab] = useState<"opps" | "biz">("opps");
  return (
    <div className="space-y-4">
      <PageTitle>Career hub</PageTitle>
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-mist p-1">
        {([["opps", "Opportunities"], ["biz", "Member businesses"]] as const).map(([k, label]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`min-h-10 rounded-lg px-2 text-sm font-semibold leading-tight transition-colors ${tab === k ? "bg-surface text-ink shadow-sm" : "text-slate hover:text-ink"}`}>{label}</button>
        ))}
      </div>
      {tab === "opps" ? <Opportunities /> : <Businesses />}
    </div>
  );
}
