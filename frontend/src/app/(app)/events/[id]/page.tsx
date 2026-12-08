"use client";

import { CalendarDays, CheckCircle2, Clock, MapPin, QrCode, Settings2, Share2, Ticket, Users, Wallet } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";

import { AgendaView } from "@/components/Agenda";
import { EventPhotos } from "@/components/EventPhotos";
import { useAuth } from "@/components/Providers";
import { DateStub, KIND_BAND } from "@/components/EventCard";
import { BackLink, Button, Card, ErrorState, inputClass, LinkButton, Notice, Spinner, StaleNotice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { eventWhen, KIND_LABEL } from "@/lib/format";
import type { Event, RegistrationStatus } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const RESULT: Record<RegistrationStatus, string> = {
  confirmed: "You're registered. See you there!",
  pending: "Request sent. A leader will confirm your place.",
  waitlist: "The event is full, so you're on the waitlist. We'll tell you if a place opens.",
  rejected: "Your registration was not approved.",
  cancelled: "Your registration is cancelled.",
};

const PAY_STATUS = {
  submitted: "Thanks! A leader will check your MoMo transaction ID.",
  confirmed: "Payment confirmed.",
  rejected: "We couldn't match your transaction ID. Check it and try again.",
};

function PayBox({ event: e, onDone }: { event: Event; onDone: () => void }) {
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (e.my_payment === "confirmed") return <Notice>{PAY_STATUS.confirmed}</Notice>;

  async function submit(x: React.FormEvent) {
    x.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/events/${e.id}/pay/`, { body: { reference: reference.trim() } });
      setReference("");
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.field("reference") ?? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section" className="space-y-3">
      <h2 className="font-display text-lg font-bold">Pay GH₵ {Number(e.price).toFixed(2)}</h2>
      {e.my_payment && <Notice tone={e.my_payment === "rejected" ? "warn" : "info"}>{PAY_STATUS[e.my_payment]}</Notice>}
      {e.my_payment !== "submitted" && (
        <form onSubmit={submit} className="space-y-3">
          {e.momo_number ? (
            <p>Send the amount by Mobile Money to <strong>{e.momo_number}</strong>{e.momo_name && <> ({e.momo_name})</>}, then enter the transaction ID from your MoMo message.</p>
          ) : <p>Pay a leader in person, or enter a MoMo transaction ID if they gave you a number.</p>}
          <label className="block font-semibold">Transaction ID
            <input required minLength={4} maxLength={40} className={`${inputClass} mt-1`} value={reference} onChange={(x) => setReference(x.target.value)} autoComplete="off" />
          </label>
          {error && <Notice tone="warn">{error}</Notice>}
          <Button type="submit" full busy={busy}>I&apos;ve paid</Button>
        </form>
      )}
    </Card>
  );
}

export default function EventPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useAuth();
  const ev = useLoad<Event>(`event-${id}`, () => api(`/api/events/${id}/`), true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "warn"; text: string }>();
  const [pickup, setPickup] = useState("");

  if (ev.loading && !ev.data) return <Spinner />;
  if (ev.error) return <ErrorState error={ev.error} onRetry={ev.reload} />;
  const e = ev.data!;

  const closesAt = new Date(e.registration_deadline ?? e.starts_at);
  const open = e.status === "published" && closesAt > new Date();
  const registered = e.my_registration && ["confirmed", "pending", "waitlist"].includes(e.my_registration);

  async function act(path: "register" | "unregister") {
    setBusy(true);
    setMsg(undefined);
    try {
      const r = await api<{ status: RegistrationStatus }>(`/api/events/${id}/${path}/`, { method: "POST", body: path === "register" ? { pickup_point: pickup } : undefined });
      // After registering, the status notice below already says the result.
      if (path === "unregister") setMsg({ tone: "info", text: RESULT[r.status] });
      ev.reload();
    } catch (err) {
      setMsg({ tone: "warn", text: err instanceof ApiError ? err.message : "That didn't work." });
    } finally {
      setBusy(false);
    }
  }

  const status = e.my_registration;
  return (
    <article className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <BackLink href="/events">Events</BackLink>
        {e.can_manage && <LinkButton variant="secondary" size="sm" href={`/leader/events/${e.id}`} className="mb-2"><Settings2 className="size-4" aria-hidden /> Manage</LinkButton>}
      </div>
      <StaleNotice show={ev.stale} />

      <section className="surface-card overflow-hidden rounded-[var(--radius-card)]">
        {e.cover_image && (
          // eslint-disable-next-line @next/next/no-img-element -- resized WebP from the API
          <img src={e.cover_image} alt="" className="aspect-[2.2/1] w-full object-cover" />
        )}
        <div className="flex">
          <DateStub iso={e.starts_at} className="w-[84px] sm:w-[110px]" />
          <span className="tear" aria-hidden />
          <header className="min-w-0 flex-1 p-4 sm:p-6">
            <h1 className="font-display text-[1.5rem] font-extrabold leading-tight tracking-[-0.01em] sm:text-[1.75rem]">{e.title}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-slate">
              <span className={`h-1.5 w-6 rounded-full ${KIND_BAND[e.kind]}`} aria-hidden />
              <span className="font-semibold">{KIND_LABEL[e.kind]}</span> · Organised by {e.organizer || "the YSA leaders"}
            </p>
            {e.status === "cancelled" && <p className="mt-2 inline-block rounded-full bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-300">This event has been cancelled</p>}
          </header>
        </div>
        <dl className="grid gap-3 border-t border-line p-4 text-[15px] sm:grid-cols-2 sm:p-6">
          <Fact icon={CalendarDays} label="When">{eventWhen(e.starts_at, e.ends_at)}</Fact>
          <Fact icon={MapPin} label="Where">
            {e.venue_name || e.gathering_place_name}
            {e.venue_address && <span className="block text-sm text-slate">{e.venue_address}</span>}
            {e.map_url && <a href={e.map_url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-orange-deep underline underline-offset-2">Open map</a>}
          </Fact>
          {e.cost_text && <Fact icon={Wallet} label="Cost">{e.cost_text}</Fact>}
          {e.capacity !== null && (
            <Fact icon={Users} label="Places">{e.spots_left ? `${e.spots_left} of ${e.capacity} places left` : "Full. You can join the waitlist."}</Fact>
          )}
          {e.requires_approval && <Fact icon={Ticket} label="Approval">A leader approves each registration.</Fact>}
        </dl>
      </section>

      <section aria-label="Your place" className="surface-card space-y-3 rounded-[var(--radius-card)] p-4 sm:p-5">
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        {registered ? (
          <>
            <p className={`flex items-center gap-2 font-semibold ${status === "confirmed" ? "text-emerald-300" : "text-ink"}`}>
              {status === "confirmed" ? <CheckCircle2 className="size-5 shrink-0" aria-hidden /> : <Clock className="size-5 shrink-0 text-orange-deep" aria-hidden />}
              {RESULT[status!]}
            </p>
            {e.price && <PayBox event={e} onDone={ev.reload} />}
          </>
        ) : status === "rejected" ? (
          <Notice tone="warn">{RESULT.rejected}</Notice>
        ) : open ? (
          <>
            {e.pickup_points.length > 0 && (
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold">Where should transport pick you up?</span>
                <select className={inputClass} value={pickup} onChange={(x) => setPickup(x.target.value)}>
                  <option value="">Choose a pickup point</option>
                  {e.pickup_points.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
            )}
            {me?.status === "pending" && <p className="text-sm text-slate">You can register once your membership is approved.</p>}
          </>
        ) : (
          e.status === "published" && <p className="text-slate">Registration has closed.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {status === "confirmed" && <LinkButton href="/qr" variant="accent" className="flex-1 sm:flex-none"><QrCode className="size-5" aria-hidden /> Show my QR code</LinkButton>}
          {!registered && status !== "rejected" && open && (
            <Button variant="accent" className="flex-1 sm:flex-none" busy={busy} disabled={me?.status === "pending" || (e.pickup_points.length > 0 && !pickup)} onClick={() => act("register")}>
              {e.spots_left === 0 ? "Join the waitlist" : e.requires_approval ? "Request a place" : e.kind === "temple_trip" ? "Book my seat" : "Register"}
            </Button>
          )}
          {e.status !== "cancelled" && (
            <a href={e.whatsapp_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-surface px-4 text-[15px] font-semibold text-ink ring-1 ring-line transition-colors hover:bg-mist sm:flex-none">
              <Share2 className="size-5" aria-hidden /> Share on WhatsApp
            </a>
          )}
        </div>
      </section>

      {e.description && <Card as="section"><h2 className="mb-1.5 font-display text-lg font-bold">About</h2><p className="whitespace-pre-line text-slate">{e.description}</p></Card>}
      {e.requirements && <Card as="section"><h2 className="mb-1.5 font-display text-lg font-bold">What to bring</h2><p className="whitespace-pre-line text-slate">{e.requirements}</p></Card>}
      <AgendaView eventId={e.id} />
      <EventPhotos eventId={e.id} />

      {registered && (
        <div className="border-t border-line pt-5">
          <Button variant="danger" busy={busy} onClick={() => act("unregister")}>Cancel my registration</Button>
        </div>
      )}
    </article>
  );
}

function Fact({ icon: Icon, label, children }: { icon: typeof MapPin; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-mist text-orange-deep" aria-hidden><Icon className="size-[18px]" /></span>
      <div className="min-w-0">
        <dt className="text-xs font-semibold text-slate">{label}</dt>
        <dd className="text-ink">{children}</dd>
      </div>
    </div>
  );
}
