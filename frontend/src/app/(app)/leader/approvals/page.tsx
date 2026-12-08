"use client";

import { UserCheck } from "lucide-react";
import { useState } from "react";

import { Avatar, Button, Card, EmptyState, ErrorState, Field, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { PendingMember, UUID } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

function PendingCard({ m, onDone }: { m: PendingMember; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function decide(decision: "approved" | "rejected") {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/approvals/${m.id}/`, { body: { decision, reason } });
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
      setBusy(false);
    }
  }

  return (
    <Card as="li" className="space-y-3">
      <div className="flex items-center gap-3">
        <Avatar name={m.display_name} photo={m.photo} size={48} />
        <div className="min-w-0">
          <p className="font-semibold">{m.first_name} {m.last_name}</p>
          <p className="text-sm text-slate">{m.ward} ward · {m.stake}</p>
          <p className="text-xs text-slate">{m.phone} · signed up {timeAgo(m.created_at)}</p>
        </div>
      </div>
      {rejecting ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); decide("rejected"); }}>
          <Field label="Why? They will see this.">
            {(id) => <textarea id={id} required rows={2} maxLength={500} className={`${inputClass} py-3`} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" busy={busy} disabled={!reason.trim()}>Reject</Button>
            <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>Back</Button>
          </div>
        </form>
      ) : (
        <div className="flex gap-2">
          <Button busy={busy} onClick={() => decide("approved")}>Approve</Button>
          <Button variant="ghost" onClick={() => setRejecting(true)}>Reject…</Button>
        </div>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
    </Card>
  );
}

type WardChange = {
  id: UUID; user_name: string; current_ward: string; current_stake: string;
  ward: string; stake: string; gathering_place: string; created_at: string;
};

function WardChangeCard({ change, onDone }: { change: WardChange; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function decide(decision: "approved" | "rejected") {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/ward-changes/${change.id}/`, { body: { decision, reason } });
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
      setBusy(false);
    }
  }

  return (
    <Card as="li" className="space-y-3">
      <div>
        <p className="font-semibold">{change.user_name}</p>
        <p className="text-sm text-slate">{change.current_ward} ward, {change.current_stake} → {change.ward} ward, {change.stake}</p>
        <p className="text-sm text-slate">Home gathering place: {change.gathering_place} · requested {timeAgo(change.created_at)}</p>
      </div>
      {rejecting ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); decide("rejected"); }}>
          <Field label="Why? They will see this.">
            {(id) => <textarea id={id} required rows={2} maxLength={500} className={`${inputClass} py-3`} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" busy={busy} disabled={!reason.trim()}>Reject transfer</Button>
            <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>Back</Button>
          </div>
        </form>
      ) : (
        <div className="flex gap-2">
          <Button busy={busy} onClick={() => decide("approved")}>Approve transfer</Button>
          <Button variant="ghost" onClick={() => setRejecting(true)}>Reject…</Button>
        </div>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
    </Card>
  );
}

type MemberConversion = {
  id: UUID; user_name: string; current_gathering_place: string;
  ward: string; stake: string; gathering_place: string; created_at: string;
};

function MemberConversionCard({ conversion, onDone }: { conversion: MemberConversion; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function decide(decision: "approved" | "rejected") {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/member-conversions/${conversion.id}/`, { body: { decision, reason } });
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
      setBusy(false);
    }
  }

  return (
    <Card as="li" className="space-y-3">
      <div>
        <p className="font-semibold">{conversion.user_name} · Friend at {conversion.current_gathering_place}</p>
        <p className="text-sm text-slate">Requesting member status in {conversion.ward} ward, {conversion.stake}; home gathering place: {conversion.gathering_place}</p>
        <p className="text-xs text-slate">Requested {timeAgo(conversion.created_at)}</p>
      </div>
      {rejecting ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); decide("rejected"); }}>
          <Field label="Why? They will see this.">
            {(id) => <textarea id={id} required rows={2} maxLength={500} className={`${inputClass} py-3`} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" busy={busy} disabled={!reason.trim()}>Decline request</Button>
            <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>Back</Button>
          </div>
        </form>
      ) : (
        <div className="flex gap-2">
          <Button busy={busy} onClick={() => decide("approved")}>Approve as member</Button>
          <Button variant="ghost" onClick={() => setRejecting(true)}>Decline…</Button>
        </div>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
    </Card>
  );
}

type NameChangeReq = { id: UUID; user_name: string; current_first_name: string; current_last_name: string; first_name: string; last_name: string; note: string; created_at: string };

function NameChangeCard({ change, onDone }: { change: NameChangeReq; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function decide(decision: "approved" | "rejected") {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/name-changes/${change.id}/`, { body: { decision, reason } });
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
      setBusy(false);
    }
  }

  return (
    <Card as="li" className="space-y-3">
      <div>
        <p className="font-semibold">{change.user_name}</p>
        <p className="text-sm text-slate">{change.current_first_name} {change.current_last_name} → <span className="font-semibold text-ink">{change.first_name} {change.last_name}</span></p>
        <p className="text-sm text-slate">{change.note ? `“${change.note}” · ` : ""}requested {timeAgo(change.created_at)}</p>
      </div>
      {rejecting ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); decide("rejected"); }}>
          <Field label="Why? They will see this.">
            {(id) => <textarea id={id} required rows={2} maxLength={500} className={`${inputClass} py-3`} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" busy={busy} disabled={!reason.trim()}>Decline change</Button>
            <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>Back</Button>
          </div>
        </form>
      ) : (
        <div className="flex gap-2">
          <Button busy={busy} onClick={() => decide("approved")}>Approve name</Button>
          <Button variant="ghost" onClick={() => setRejecting(true)}>Decline…</Button>
        </div>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
    </Card>
  );
}

export default function ApprovalsPage() {
  const list = useLoad<PendingMember[]>("approvals", () => api("/api/approvals/"));
  const wardChanges = useLoad<WardChange[]>("ward-changes", () => api("/api/ward-changes/"));
  const conversions = useLoad<MemberConversion[]>("member-conversions", () => api("/api/member-conversions/"));
  const names = useLoad<NameChangeReq[]>("name-changes", () => api("/api/name-changes/"));
  const reload = () => { list.reload(); wardChanges.reload(); conversions.reload(); names.reload(); };
  return (
    <div className="space-y-4">
      <PageTitle>Approvals</PageTitle>
      <p className="text-sm text-slate">Review new members, ward transfers, friend-to-member requests and name changes in your scope. Phone numbers are partly hidden.</p>
      {list.loading && !list.data && wardChanges.loading && !wardChanges.data && conversions.loading && !conversions.data ? <Spinner /> : null}
      {list.error && <ErrorState error={list.error} onRetry={reload} />}
      {wardChanges.error && <ErrorState error={wardChanges.error} onRetry={reload} />}
      {conversions.error && <ErrorState error={conversions.error} onRetry={reload} />}
      {list.data?.length ? <ul className="space-y-3">{list.data.map((m) => <PendingCard key={m.id} m={m} onDone={reload} />)}</ul> : null}
      {wardChanges.data?.length ? (
        <section aria-labelledby="ward-changes" className="space-y-3">
          <h2 id="ward-changes" className="font-display text-lg font-bold">Ward transfer requests</h2>
          <ul className="space-y-3">{wardChanges.data.map((change) => <WardChangeCard key={change.id} change={change} onDone={reload} />)}</ul>
        </section>
      ) : null}
      {conversions.data?.length ? (
        <section aria-labelledby="member-conversions" className="space-y-3">
          <h2 id="member-conversions" className="font-display text-lg font-bold">Friends asking to become members</h2>
          <ul className="space-y-3">{conversions.data.map((conversion) => <MemberConversionCard key={conversion.id} conversion={conversion} onDone={reload} />)}</ul>
        </section>
      ) : null}
      {names.error && <ErrorState error={names.error} onRetry={reload} />}
      {names.data?.length ? (
        <section aria-labelledby="name-changes" className="space-y-3">
          <h2 id="name-changes" className="font-display text-lg font-bold">Name changes</h2>
          <ul className="space-y-3">{names.data.map((change) => <NameChangeCard key={change.id} change={change} onDone={reload} />)}</ul>
        </section>
      ) : null}
      {!names.data?.length && !list.loading && !wardChanges.loading && !conversions.loading && !list.data?.length && !wardChanges.data?.length && !conversions.data?.length && !list.error && !wardChanges.error && !conversions.error && (
        <EmptyState icon={<UserCheck className="size-8" />} title="All caught up" body="No membership, ward transfer or conversion requests are waiting." />
      )}
    </div>
  );
}
