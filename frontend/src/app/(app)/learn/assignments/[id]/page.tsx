"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Button, Card, ErrorState, Field, inputClass, LinkButton, Notice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { dueLabel } from "@/lib/learning";
import type { Assignment } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function AssignmentPage() {
  const { id } = useParams<{ id: string }>();
  const item = useLoad<Assignment>(`assignment-${id}`, () => api(`/api/assignments/${id}/`));
  const [draft, setDraft] = useState<{ text: string; link: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (item.loading && !item.data) return <Spinner />;
  if (item.error) return <ErrorState error={item.error} onRetry={item.reload} />;
  const a = item.data!;
  const sub = a.my_submission;
  const form = draft ?? { text: sub?.text ?? "", link: sub?.link ?? "" };
  const editing = !a.can_manage && !sub?.graded_at && (!sub || draft !== undefined);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/assignments/${id}/submit/`, { body: form });
      setDraft(undefined);
      item.reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Link href={`/learn/${a.course}`} className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> {a.course_title}
      </Link>
      <div>
        <h1 className="font-display text-2xl font-extrabold">{a.title}</h1>
        <p className="text-slate">{dueLabel(a.due_at)} · {a.points} points{!a.is_published && " · Draft"}</p>
      </div>
      {a.instructions && <Card><p className="whitespace-pre-line leading-relaxed">{a.instructions}</p></Card>}

      {a.can_manage && <LinkButton variant="navy" href={`/learn/${a.course}/manage?tab=Assignments&grade=${a.id}`}>Grade submissions ({a.ungraded_count ?? 0} waiting)</LinkButton>}

      {sub?.graded_at && (
        <Card className="space-y-1 ring-1 ring-spark/30">
          <p className="text-sm font-semibold text-slate">Your grade</p>
          <p className="font-display text-3xl font-extrabold">{sub.score} <span className="text-lg text-slate">/ {a.points}</span></p>
          {sub.feedback && <p className="whitespace-pre-line pt-1">{sub.feedback}</p>}
        </Card>
      )}

      {sub && !editing && (
        <Card as="section" className="space-y-2">
          <h2 className="font-display text-lg font-bold">Your work</h2>
          <p className="text-sm text-slate">Handed in {timeAgo(sub.submitted_at)}{sub.late && " · late"}</p>
          {sub.text && <p className="whitespace-pre-line">{sub.text}</p>}
          {sub.link && <a href={sub.link} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-orange-deep underline">{sub.link}</a>}
          {!sub.graded_at && <Button variant="ghost" onClick={() => setDraft({ text: sub.text, link: sub.link })}>Change my work</Button>}
          {!sub.graded_at && <p className="text-sm text-slate">You can change it until the teacher grades it.</p>}
        </Card>
      )}

      {editing && (
        <Card as="section">
          <form onSubmit={submit} className="space-y-3">
            <h2 className="font-display text-lg font-bold">Hand in your work</h2>
            <Field label="Your answer">
              {(fid) => <textarea id={fid} rows={8} maxLength={20000} className={`${inputClass} py-3`} value={form.text} onChange={(e) => setDraft({ ...form, text: e.target.value })} />}
            </Field>
            <Field label="Link (optional)" hint="For example a Google Doc shared with your teacher.">
              {(fid, desc) => <input id={fid} aria-describedby={desc} type="url" inputMode="url" placeholder="https://" className={inputClass} value={form.link} onChange={(e) => setDraft({ ...form, link: e.target.value })} />}
            </Field>
            {error && <Notice tone="warn">{error}</Notice>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" busy={busy} disabled={!form.text.trim() && !form.link}>{sub ? "Hand in again" : "Hand in"}</Button>
              {sub && <Button type="button" variant="ghost" onClick={() => setDraft(undefined)}>Cancel</Button>}
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
