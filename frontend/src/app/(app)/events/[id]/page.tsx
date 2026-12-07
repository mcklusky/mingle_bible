"use client";

import { CalendarDays, ChevronLeft, MapPin, Share2, Ticket, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { AgendaView } from "@/components/Agenda";
import { EventPhotos } from "@/components/EventPhotos";
import { useAuth } from "@/components/Providers";
import { Button, Card, ErrorState, inputClass, LinkButton, Notice, Spinner, StaleNotice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { eventWhen } from "@/lib/format";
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

  return (
    <article className="space-y-4">
      <Link href="/events" className="inline-flex min-h-11 items-center gap-1 font-semibold text-slate">
        <ChevronLeft className="size-5" aria-hidden /> Events
      </Link>
      <StaleNotice show={ev.stale} />

      {e.cover_image && (
        // eslint-disable-next-line @next/next/no-img-element -- resized WebP from the API
        <img src={e.cover_image} alt="" className="aspect-video w-full rounded-[var(--radius-card)] object-cover" />
      )}

      <header>
        {e.status === "cancelled" && <p className="mb-1 font-semibold text-red-300">This event has been cancelled.</p>}
        <h1 className="font-display text-2xl font-extrabold">{e.title}</h1>
        <p className="text-slate">Organised by {e.organizer || "the YSA leaders"}</p>
      </header>

      <Card className="space-y-3">
        <p className="flex items-start gap-3"><CalendarDays className="mt-0.5 size-5 shrink-0 text-orange-deep" aria-hidden />{eventWhen(e.starts_at, e.ends_at)}</p>
        <p className="flex items-start gap-3">
          <MapPin className="mt-0.5 size-5 shrink-0 text-orange-deep" aria-hidden />
          <span>
            {e.venue_name || e.gathering_place_name}
            {e.venue_address && <span className="block text-sm text-slate">{e.venue_address}</span>}
            {e.map_url && <a href={e.map_url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-orange-deep underline">Open map</a>}
          </span>
        </p>
        {e.cost_text && <p className="flex items-start gap-3"><Wallet className="mt-0.5 size-5 shrink-0 text-orange-deep" aria-hidden />{e.cost_text}</p>}
        {e.capacity !== null && (
          <p className="flex items-start gap-3"><Users className="mt-0.5 size-5 shrink-0 text-orange-deep" aria-hidden />
            {e.spots_left ? `${e.spots_left} of ${e.capacity} places left` : "Full. You can join the waitlist."}
          </p>
        )}
        {e.requires_approval && <p className="flex items-start gap-3"><Ticket className="mt-0.5 size-5 shrink-0 text-orange-deep" aria-hidden />A leader approves each registration.</p>}
      </Card>

      {e.description && <Card><h2 className="mb-1 font-semibold">About</h2><p className="whitespace-pre-line text-slate">{e.description}</p></Card>}
      {e.requirements && <Card><h2 className="mb-1 font-semibold">What to bring</h2><p className="whitespace-pre-line text-slate">{e.requirements}</p></Card>}
      <AgendaView eventId={e.id} />
      <EventPhotos eventId={e.id} />

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <div className="space-y-2">
        {e.can_manage && <LinkButton variant="navy" href={`/leader/events/${e.id}`} className="w-full">Manage event</LinkButton>}
        {registered ? (
          <>
            <Notice>{RESULT[e.my_registration!]}</Notice>
            {e.price && <PayBox event={e} onDone={ev.reload} />}
            {e.my_registration === "confirmed" && <Link href="/qr" className="flex min-h-12 items-center justify-center rounded-full bg-navy font-semibold text-white">Show my QR code</Link>}
            <Button variant="ghost" full busy={busy} onClick={() => act("unregister")}>Cancel my registration</Button>
          </>
        ) : e.my_registration === "rejected" ? (
          <Notice tone="warn">{RESULT.rejected}</Notice>
        ) : open ? (
          <>
            {e.pickup_points.length > 0 && (
              <label className="block space-y-1">
                <span className="font-semibold">Where should transport pick you up?</span>
                <select className={inputClass} value={pickup} onChange={(x) => setPickup(x.target.value)}>
                  <option value="">Choose a pickup point</option>
                  {e.pickup_points.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
            )}
            <Button full busy={busy} disabled={me?.status === "pending" || (e.pickup_points.length > 0 && !pickup)} onClick={() => act("register")}>
              {e.spots_left === 0 ? "Join the waitlist" : e.requires_approval ? "Request a place" : e.kind === "temple_trip" ? "Book my seat" : "Register"}
            </Button>
          </>
        ) : (
          e.status === "published" && <Notice>Registration has closed.</Notice>
        )}
        {me?.status === "pending" && open && <p className="text-center text-sm text-slate">You can register once your membership is approved.</p>}
        {e.status !== "cancelled" && (
          <a href={e.whatsapp_url} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-surface font-semibold text-ink ring-1 ring-line">
            <Share2 className="size-5" aria-hidden /> Share on WhatsApp
          </a>
        )}
      </div>
    </article>
  );
}
