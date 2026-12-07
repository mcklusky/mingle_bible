"use client";

import { UserCheck } from "lucide-react";
import { useState } from "react";

import { Avatar, Button, Card, EmptyState, ErrorState, Field, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { PendingMember } from "@/lib/types";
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

export default function ApprovalsPage() {
  const list = useLoad<PendingMember[]>("approvals", () => api("/api/approvals/"));
  return (
    <div className="space-y-4">
      <PageTitle>New members</PageTitle>
      <p className="text-sm text-slate">Approve people you know belong to the ward. Phone numbers are partly hidden.</p>
      {list.loading && !list.data ? <Spinner /> : list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data?.length ? (
        <EmptyState icon={<UserCheck className="size-8" />} title="All caught up" body="No one is waiting for approval." />
      ) : (
        <ul className="space-y-3">{list.data.map((m) => <PendingCard key={m.id} m={m} onDone={list.reload} />)}</ul>
      )}
    </div>
  );
}
