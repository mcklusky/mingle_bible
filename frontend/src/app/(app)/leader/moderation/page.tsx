"use client";

import { ShieldCheck } from "lucide-react";
import { useState } from "react";

import { REPORT_REASONS } from "@/components/Feed";
import { useAuth } from "@/components/Providers";
import { Button, Card, EmptyState, ErrorState, Field, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { can } from "@/lib/roles";
import type { ModQueue, ModTarget, ReportTarget } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const REASON_LABEL = Object.fromEntries(REPORT_REASONS) as Record<string, string>;

type Action =
  | { kind: "content"; type: ReportTarget; action: "hide" | "approve" }
  | { kind: "dismiss"; reportId: string }
  | { kind: "user"; action: "warn" | "suspend" };

const NEEDS_REASON = (a: Action) => (a.kind === "content" && a.action === "hide") || a.kind === "user";
const CONFIRM_LABEL: Record<string, string> = { hide: "Hide it", approve: "Approve", dismiss: "Keep it", warn: "Send warning", suspend: "Suspend account" };

function Item({ target, type, header, reportId, onDone }: {
  target: ModTarget; type: ReportTarget; header: React.ReactNode; reportId?: string; onDone: () => void;
}) {
  const { me } = useAuth();
  const [pending, setPending] = useState<Action>();
  const [reason, setReason] = useState("");
  const [days, setDays] = useState<number | null>(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();

  async function run(a: Action) {
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    try {
      if (a.kind === "content") await api(`/api/moderation/${type}/${target.id}/`, { body: { action: a.action, reason } });
      else if (a.kind === "dismiss") await api(`/api/moderation/reports/${a.reportId}/dismiss/`, { body: { outcome: reason } });
      else {
        await api(`/api/moderation/users/${target.author.id}/`, { body: { action: a.action, reason, ...(a.action === "suspend" ? { days } : {}) } });
        setDone(`${a.action === "warn" ? "Warning sent to" : "Suspended"} ${target.author.display_name}.`);
      }
      setPending(undefined);
      setReason("");
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  const label = (a: Action) => CONFIRM_LABEL[a.kind === "dismiss" ? "dismiss" : a.action];
  const pick = (a: Action) => (NEEDS_REASON(a) ? setPending(a) : run(a));

  return (
    <Card as="li" className="space-y-3">
      <div className="text-xs text-slate">{header}</div>
      {target.image && (
        // eslint-disable-next-line @next/next/no-img-element -- resized WebP from the API
        <img src={target.image} alt="Reported photo" className="max-h-72 rounded-2xl object-contain" />
      )}
      {(target.text || !target.image) && <blockquote className="whitespace-pre-line rounded-2xl bg-mist p-3 text-sm">{target.text || <em>(photos only)</em>}</blockquote>}
      <p className="text-sm text-slate">By <strong className="text-ink">{target.author.display_name}</strong> · {type} · {target.status.replace("_", " ")}</p>
      {pending ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(pending); }}>
          <Field label={pending.kind === "user" ? `Why? ${target.author.display_name} will see this.` : "Why? The author and reporter will be told."}>
            {(id) => <textarea id={id} required rows={2} maxLength={500} className={`${inputClass} py-3`} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          {pending.kind === "user" && pending.action === "suspend" && (
            <Field label="For how long?">
              {(id) => (
                <select id={id} className={inputClass} value={days ?? ""} onChange={(e) => setDays(e.target.value ? Number(e.target.value) : null)}>
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="">Until a leader lifts it</option>
                </select>
              )}
            </Field>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant={pending.kind === "user" && pending.action === "suspend" ? "danger" : "navy"} busy={busy} disabled={!reason.trim()}>{label(pending)}</Button>
            <Button type="button" variant="ghost" onClick={() => setPending(undefined)}>Back</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {target.status === "pending_review" && <Button busy={busy} onClick={() => pick({ kind: "content", type, action: "approve" })}>Approve</Button>}
          {target.status !== "hidden" && <Button variant="navy" onClick={() => pick({ kind: "content", type, action: "hide" })}>Hide…</Button>}
          {reportId && <Button variant="ghost" busy={busy} onClick={() => pick({ kind: "dismiss", reportId })}>Keep it</Button>}
          <Button variant="ghost" onClick={() => pick({ kind: "user", action: "warn" })}>Warn author…</Button>
          {can(me, "suspend") && <Button variant="danger" onClick={() => pick({ kind: "user", action: "suspend" })}>Suspend…</Button>}
        </div>
      )}
      {done && <Notice>{done}</Notice>}
      {error && <Notice tone="warn">{error}</Notice>}
    </Card>
  );
}

export default function ModerationPage() {
  const queue = useLoad<ModQueue>("mod-queue", () => api("/api/moderation/queue/"));
  const q = queue.data;
  return (
    <div className="space-y-4">
      <PageTitle>Review</PageTitle>
      {queue.loading && !q ? <Spinner /> : queue.error ? <ErrorState error={queue.error} onRetry={queue.reload} /> : !q || (!q.reports.length && !q.pending_posts.length && !q.pending_statuses?.length && !q.pending_reels?.length) ? (
        <EmptyState icon={<ShieldCheck className="size-8" />} title="Nothing to review" body="Reports and posts waiting for approval will show up here." />
      ) : (
        <>
          {q.reports.length > 0 && (
            <section aria-labelledby="reports" className="space-y-3">
              <h2 id="reports" className="font-display text-lg font-bold">Reports</h2>
              <ul className="space-y-3">
                {q.reports.map((r) => (
                  <Item key={r.id} target={r.target} type={r.target_type} reportId={r.id} onDone={queue.reload}
                    header={<><strong className="text-orange-deep">{REASON_LABEL[r.reason] ?? r.reason}</strong> · reported {timeAgo(r.created_at)}{r.text && <> · &ldquo;{r.text}&rdquo;</>}</>} />
                ))}
              </ul>
            </section>
          )}
          {q.pending_posts.length > 0 && (
            <section aria-labelledby="pending" className="space-y-3">
              <h2 id="pending" className="font-display text-lg font-bold">Waiting for approval</h2>
              <p className="text-sm text-slate">Posts from friends and warned members wait here until approved.</p>
              <ul className="space-y-3">
                {q.pending_posts.map((p) => <Item key={p.id} target={p} type="post" header="New post" onDone={queue.reload} />)}
              </ul>
            </section>
          )}
          {!!q.pending_reels?.length && (
            <section aria-labelledby="pending-reels" className="space-y-3">
              <h2 id="pending-reels" className="font-display text-lg font-bold">Reels waiting for approval</h2>
              <ul className="space-y-3">
                {q.pending_reels.map((p) => <Item key={p.id} target={p} type="reel" header="New reel" onDone={queue.reload} />)}
              </ul>
            </section>
          )}
          {!!q.pending_statuses?.length && (
            <section aria-labelledby="pending-status" className="space-y-3">
              <h2 id="pending-status" className="font-display text-lg font-bold">Statuses waiting for approval</h2>
              <p className="text-sm text-slate">They disappear 24 hours after posting, so check these soon.</p>
              <ul className="space-y-3">
                {q.pending_statuses.map((p) => <Item key={p.id} target={p} type="status" header="New status" onDone={queue.reload} />)}
              </ul>
            </section>
          )}
        </>
      )}
      <MessageReports />
    </div>
  );
}

type MessageReportRow = {
  id: string; reason: string; text: string; created_at: string;
  message: { id: string; text: string; hidden: boolean; created_at: string };
  sender: { id: string; display_name: string; photo: string | null };
};

/** Reported private messages: moderators see only the reported message, never the whole chat. */
function MessageReports() {
  const { me } = useAuth();
  const list = useLoad<MessageReportRow[]>("mod-messages", () => api("/api/moderation/messages/"));
  const [error, setError] = useState<string>();
  if (!list.data?.length) return null;

  async function act(id: string, action: "hide" | "dismiss") {
    setError(undefined);
    try {
      await api(`/api/moderation/messages/${id}/`, { body: { action } });
      list.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    }
  }

  async function userAction(senderId: string, action: "warn" | "suspend") {
    const reason = prompt(action === "warn" ? "Why are you warning them? They will see this." : "Why are you suspending them for 7 days? They will see this.");
    if (!reason?.trim()) return;
    setError(undefined);
    try {
      await api(`/api/moderation/users/${senderId}/`, { body: { action, reason, ...(action === "suspend" ? { days: 7 } : {}) } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    }
  }

  return (
    <section aria-labelledby="msg-reports" className="space-y-3">
      <h2 id="msg-reports" className="font-display text-lg font-bold">Reported messages</h2>
      {error && <Notice tone="warn">{error}</Notice>}
      <ul className="space-y-3">
        {list.data.map((r) => (
          <Card as="li" key={r.id} className="space-y-2">
            <p className="text-xs text-slate"><strong className="text-orange-deep">{REASON_LABEL[r.reason] ?? r.reason}</strong> · reported {timeAgo(r.created_at)}{r.text && <> · &ldquo;{r.text}&rdquo;</>}</p>
            <blockquote className="whitespace-pre-line rounded-2xl bg-mist p-3 text-sm">{r.message.text}</blockquote>
            <p className="text-sm text-slate">Sent by <strong className="text-ink">{r.sender.display_name}</strong></p>
            <div className="flex flex-wrap gap-2">
              <Button variant="navy" onClick={() => act(r.id, "hide")}>Remove message</Button>
              <Button variant="ghost" onClick={() => act(r.id, "dismiss")}>Keep it</Button>
              <Button variant="ghost" onClick={() => userAction(r.sender.id, "warn")}>Warn sender…</Button>
              {can(me, "suspend") && <Button variant="danger" onClick={() => userAction(r.sender.id, "suspend")}>Suspend 7 days…</Button>}
            </div>
          </Card>
        ))}
      </ul>
    </section>
  );
}
