"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Card, Field, inputClass, Notice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { shrinkImage } from "@/lib/shrinkImage";
import { fromLocalInput, KIND_LABEL, toLocalInput } from "@/lib/format";
import type { AudienceOption, Event, Named } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const AUDIENCE_LABEL: Record<Event["audience_scope"], string> = {
  ward: "Ward", stake: "Stake", region: "Region (several stakes)", gathering_place: "Gathering place", national: "All Ghana",
};

type Options = { audiences: AudienceOption[]; gathering_places: Named[] };

const NL = "\n"; // pickup points are edited one per line

/** Create (no `event`) or edit an event. The server checks the audience and dates again. */
export function EventForm({ event }: { event?: Event }) {
  const router = useRouter();
  const options = useLoad<Options>("event-options", () => api("/api/events/audiences/"));
  const [f, setF] = useState(() => ({
    title: event?.title ?? "", description: event?.description ?? "",
    audience: event ? `${event.audience_scope}:${event.audience_scope_id}` : "",
    gathering_place: event?.gathering_place ?? "",
    starts_at: toLocalInput(event?.starts_at ?? null), ends_at: toLocalInput(event?.ends_at ?? null),
    venue_name: event?.venue_name ?? "", venue_address: event?.venue_address ?? "", map_url: event?.map_url ?? "",
    capacity: event?.capacity?.toString() ?? "", registration_deadline: toLocalInput(event?.registration_deadline ?? null),
    requires_approval: event?.requires_approval ?? false, friends_welcome: event?.friends_welcome ?? true,
    cost_text: event?.cost_text ?? "", price: event?.price ?? "", momo_number: event?.momo_number ?? "", momo_name: event?.momo_name ?? "",
    requirements: event?.requirements ?? "",
    kind: event?.kind ?? "activity", pickup_points: (event?.pickup_points ?? []).join(NL),
  }));
  const [cover, setCover] = useState<File>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string>();

  if (options.loading && !options.data) return <Spinner />;
  const opts = options.data;
  if (!opts?.audiences.length) return <Notice tone="warn">You don&apos;t have a leader role that can create events.</Notice>;
  // Defaults for a new event: the first audience and venue the leader can use.
  const audience = f.audience || `${opts.audiences[0].audience}:${opts.audiences[0].id}`;
  const place = f.gathering_place || opts.gathering_places[0]?.id || "";

  async function save(status: "draft" | "published") {
    setBusy(status);
    setErrors({});
    const [audience_scope, audience_scope_id] = audience.split(":");
    const body = {
      title: f.title, description: f.description, audience_scope, audience_scope_id, gathering_place: place,
      starts_at: fromLocalInput(f.starts_at), ends_at: fromLocalInput(f.ends_at),
      venue_name: f.venue_name, venue_address: f.venue_address, map_url: f.map_url,
      capacity: f.capacity ? Number(f.capacity) : null, registration_deadline: fromLocalInput(f.registration_deadline),
      requires_approval: f.requires_approval, friends_welcome: f.friends_welcome,
      cost_text: f.cost_text, price: f.price || null, momo_number: f.momo_number, momo_name: f.momo_name,
      requirements: f.requirements, status, kind: f.kind,
      pickup_points: f.pickup_points.split(NL).map((p) => p.trim()).filter(Boolean),
    };
    try {
      const saved = await api<Event>(event ? `/api/events/${event.id}/` : "/api/events/", { method: event ? "PATCH" : "POST", body });
      if (cover) {
        const form = new FormData();
        form.append("cover_image", await shrinkImage(cover, 1200));
        await api(`/api/events/${saved.id}/cover/`, { method: "PUT", form });
      }
      router.push(`/leader/events/${saved.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.data && typeof e.data === "object") {
        const entries = Object.entries(e.data as Record<string, unknown>).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)]);
        setErrors(Object.fromEntries(entries));
      } else setErrors({ detail: "You're offline or something went wrong. Try again." });
      setBusy(undefined);
    }
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target instanceof HTMLInputElement && e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const input = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
    <Field label={label} error={errors[k]} hint={hint}>
      {(id, desc) => <input id={id} aria-describedby={desc} aria-invalid={!!errors[k]} className={inputClass} value={String(f[k])} onChange={set(k)} {...props} />}
    </Field>
  );
  const check = (k: "requires_approval" | "friends_welcome", label: string) => (
    <label className="flex items-start gap-3">
      <input type="checkbox" className="mt-1 size-5 accent-orange" checked={f[k]} onChange={set(k)} />
      <span className="text-sm">{label}</span>
    </label>
  );
  const nonField = errors.detail ?? errors.non_field_errors;

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save("published"); }}>
      <Card className="space-y-4">
        <Field label="Type" error={errors.kind}>
          {(id) => (
            <select id={id} className={inputClass} value={f.kind} onChange={set("kind")}>
              {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
        </Field>
        {input("title", "Title", { required: true, maxLength: 120 })}
        <Field label="Who is it for?" error={errors.audience_scope}>
          {(id, desc) => (
            <select id={id} aria-describedby={desc} className={inputClass} value={audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>
              {opts.audiences.map((a) => <option key={`${a.audience}:${a.id}`} value={`${a.audience}:${a.id}`}>{AUDIENCE_LABEL[a.audience]}: {a.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="Gathering place" error={errors.gathering_place}>
          {(id, desc) => (
            <select id={id} aria-describedby={desc} className={inputClass} value={place} onChange={(e) => setF({ ...f, gathering_place: e.target.value })}>
              {opts.gathering_places.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          )}
        </Field>
        {input("starts_at", "Starts", { type: "datetime-local", required: true })}
        {input("ends_at", "Ends", { type: "datetime-local", required: true })}
        <Field label="About" error={errors.description}>
          {(id, desc) => <textarea id={id} aria-describedby={desc} rows={4} className={`${inputClass} py-3`} value={f.description} onChange={set("description")} />}
        </Field>
      </Card>
      <Card className="space-y-4">
        {input("venue_name", "Venue", { maxLength: 120 }, "Leave empty to use the gathering place.")}
        {input("venue_address", "Address", { maxLength: 255 })}
        {input("map_url", "Map link", { type: "url", inputMode: "url" })}
        {input("cost_text", "Cost", { maxLength: 120 }, "For example: Free, or GH₵ 20 for food.")}
        {input("price", "Price to collect in GH₵ (optional)", { type: "number", min: 0, step: "0.01", inputMode: "decimal" }, "Leave empty for free events. Members pay by Mobile Money and enter the transaction ID; you confirm it.")}
        {f.price && (
          <div className="grid grid-cols-2 gap-3">
            {input("momo_number", "MoMo number to pay", { type: "tel", maxLength: 20 })}
            {input("momo_name", "Registered name", { maxLength: 80 })}
          </div>
        )}
        <Field label="Transport pickup points (optional)" error={errors.pickup_points} hint="One per line. People choose one when they register; useful for temple trips.">
          {(id, desc) => <textarea id={id} aria-describedby={desc} rows={3} className={`${inputClass} py-3`} value={f.pickup_points} onChange={set("pickup_points")} />}
        </Field>
        <Field label="What to bring" error={errors.requirements}>
          {(id, desc) => <textarea id={id} aria-describedby={desc} rows={2} className={`${inputClass} py-3`} value={f.requirements} onChange={set("requirements")} />}
        </Field>
      </Card>
      <Card className="space-y-4">
        {input("capacity", "Places", { type: "number", min: 1, inputMode: "numeric" }, "Leave empty for no limit. When full, people join a waitlist.")}
        {input("registration_deadline", "Registration closes", { type: "datetime-local" })}
        {check("requires_approval", "I approve each registration")}
        {check("friends_welcome", "Friends of the Church are welcome")}
        <Field label="Cover photo (optional)" error={errors.cover_image}>
          {(id) => <input id={id} type="file" accept="image/jpeg,image/png,image/webp" className="text-sm" onChange={(e) => setCover(e.target.files?.[0])} />}
        </Field>
      </Card>
      {nonField && <Notice tone="warn">{nonField}</Notice>}
      {Object.keys(errors).length > 0 && !nonField && <Notice tone="warn">Please fix the highlighted fields.</Notice>}
      <div className="grid gap-2">
        <Button type="submit" full busy={busy === "published"} disabled={!!busy}>{event?.status === "published" ? "Save changes" : "Publish"}</Button>
        {event?.status !== "published" && <Button type="button" variant="ghost" full busy={busy === "draft"} disabled={!!busy} onClick={() => save("draft")}>Save as draft</Button>}
      </div>
    </form>
  );
}
