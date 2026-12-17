"use client";

import { Heart, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ReportForm } from "@/components/Feed";
import { useAuth } from "@/components/Providers";
import { Avatar, Notice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { ReportTarget, UUID } from "@/lib/types";

type ThreadComment = { id: UUID; author: { id: UUID; display_name: string; photo: string | null }; text: string; parent: UUID | null; like_count: number; liked: boolean; created_at: string };

/** Comments drawer over the bottom of a reel or status: replies (one level) and likes.
 * `base` lists and creates; `/api/<item>/comments/<id>/` deletes and `.../like/` likes. */
export function CommentsDrawer({ base, item, reportTarget, labelId, onClose, onCount }: {
  base: string; item: "reels" | "statuses" | "events/photos"; reportTarget: ReportTarget; labelId: string; onClose: () => void; onCount: (n: number) => void;
}) {
  const { me } = useAuth();
  const [list, setList] = useState<ThreadComment[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [reporting, setReporting] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<ThreadComment[]>(base).then(setList, () => setError("Couldn't load comments."));
  }, [base]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      const c = await api<ThreadComment>(base, { body: { text: text.trim(), parent: replyTo?.id ?? null } });
      const next = [...(list ?? []), c];
      setList(next);
      onCount(next.length);
      setText("");
      setReplyTo(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't send your comment.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    await api(`/api/${item}/comments/${id}/`, { method: "DELETE" });
    const next = (list ?? []).filter((c) => c.id !== id && c.parent !== id); // a comment's replies go with it
    setList(next);
    onCount(next.length);
  }

  async function like(c: ThreadComment) {
    const liked = !c.liked;
    const swap = (x: ThreadComment) => setList((all) => all?.map((y) => (y.id === x.id ? x : y)) ?? null);
    swap({ ...c, liked, like_count: c.like_count + (liked ? 1 : -1) });
    try { await api(`/api/${item}/comments/${c.id}/like/`, { method: liked ? "PUT" : "DELETE" }); }
    catch { swap(c); }
  }

  function reply(c: ThreadComment) {
    setReplyTo({ id: c.parent ?? c.id, name: c.author.display_name });
    field.current?.focus();
  }

  const tops = (list ?? []).filter((c) => !c.parent);
  const repliesTo = (id: string) => (list ?? []).filter((c) => c.parent === id);

  const row = (c: ThreadComment, small = false) => (
    <div className="flex gap-3">
      <Avatar name={c.author.display_name} photo={c.author.photo} size={small ? 26 : 32} />
      <div className="min-w-0 flex-1">
        <p className="text-sm"><span className="font-semibold">{c.author.display_name}</span> <span className="whitespace-pre-line break-words">{c.text}</span></p>
        <div className="flex flex-wrap items-center gap-x-4 text-xs font-semibold text-slate">
          <button type="button" onClick={() => reply(c)} className="min-h-9 hover:text-ink">Reply</button>
          {c.author.id === me?.id ? (
            <button type="button" onClick={() => remove(c.id)} className="min-h-9 hover:text-ink">Delete</button>
          ) : (
            <button type="button" onClick={() => setReporting(c.id)} className="min-h-9 hover:text-ink">Report</button>
          )}
        </div>
        {reporting === c.id && <ReportForm targetType={reportTarget} targetId={c.id} onClose={() => setReporting(null)} />}
      </div>
      <button type="button" onClick={() => like(c)} aria-pressed={c.liked} aria-label={`${c.liked ? "Unlike" : "Like"} comment (${c.like_count})`}
        className="flex min-h-11 w-9 shrink-0 flex-col items-center justify-start pt-0.5 text-slate">
        <Heart className={`size-4 ${c.liked ? "fill-orange text-orange" : ""}`} aria-hidden />
        <span className="text-[11px] tabular-nums" aria-hidden>{c.like_count || ""}</span>
      </button>
    </div>
  );

  return (
    <div role="dialog" aria-modal="true" aria-labelledby={labelId} className="absolute inset-0 z-20 flex flex-col justify-end bg-black/40" onClick={onClose} onKeyDown={(e) => e.stopPropagation()}>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[70%] flex-col rounded-t-3xl bg-surface text-ink">
        <div className="flex items-center justify-between border-b border-line px-4 py-2">
          <h2 id={labelId} className="font-display text-base font-bold">Comments{list ? ` (${list.length})` : ""}</h2>
          <button type="button" onClick={onClose} aria-label="Close comments" className="grid size-11 place-items-center rounded-full hover:bg-mist"><X className="size-5" aria-hidden /></button>
        </div>
        <ul className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {list === null && !error && <li><Spinner /></li>}
          {list?.length === 0 && <li className="py-6 text-center text-sm text-slate">No comments yet. Say something kind!</li>}
          {tops.map((c) => (
            <li key={c.id}>
              {row(c)}
              {repliesTo(c.id).length > 0 && (
                <ul className="ml-11 mt-2 space-y-2 border-l-2 border-line pl-3">
                  {repliesTo(c.id).map((r) => <li key={r.id}>{row(r, true)}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
        {error && <div className="px-4 pb-2"><Notice tone="warn">{error}</Notice></div>}
        {replyTo && (
          <p className="flex items-center justify-between border-t border-line bg-mist px-4 py-1.5 text-xs text-slate">
            <span>Replying to <strong className="text-ink">{replyTo.name}</strong></span>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="grid size-9 place-items-center"><X className="size-4" aria-hidden /></button>
          </p>
        )}
        <form onSubmit={send} className="flex items-center gap-2 border-t border-line px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <label htmlFor={`${labelId}-input`} className="sr-only">Write a comment</label>
          <input ref={field} id={`${labelId}-input`} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={replyTo ? `Reply to ${replyTo.name.split(" ")[0]}…` : "Add a comment…"} autoComplete="off"
            className="block min-h-11 flex-1 rounded-full border border-line bg-canvas px-4 text-base focus:border-link focus:outline-none focus:ring-3 focus:ring-orange/25" />
          <button type="submit" disabled={busy || !text.trim()} aria-label="Send comment" className="grid size-11 place-items-center rounded-full bg-orange text-on-accent disabled:opacity-50">
            <Send className="size-5" aria-hidden />
          </button>
        </form>
      </div>
    </div>
  );
}
