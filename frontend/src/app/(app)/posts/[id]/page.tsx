"use client";

import { ChevronLeft, Flag, Heart, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { PostCard, ReportForm } from "@/components/Feed";
import { useAuth } from "@/components/Providers";
import { Avatar, Button, Card, ErrorState, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { Comment, Page, Post } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { me } = useAuth();
  const post = useLoad<Post>(`post-${id}`, () => api(`/api/posts/${id}/`));
  const comments = useLoad<Page<Comment>>(`comments-${id}`, () => api(`/api/posts/${id}/comments/`));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [reporting, setReporting] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const [likes, setLikes] = useState<Record<string, { liked: boolean; n: number }>>({}); // optimistic overrides
  const field = useRef<HTMLInputElement>(null);

  if (post.loading && !post.data) return <Spinner />;
  if (post.error) return <ErrorState error={post.error} onRetry={post.reload} />;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/posts/${id}/comments/`, { body: { text, parent: replyTo?.id ?? null } });
      setText("");
      setReplyTo(null);
      comments.reload();
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("text") ?? err.message) : "Couldn't send.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(cid: string) {
    if (!confirm("Delete your comment?")) return;
    await api(`/api/comments/${cid}/`, { method: "DELETE" });
    comments.reload();
  }

  const canComment = (me?.status === "active" || me?.status === "limited") && post.data!.status === "visible";
  const all = comments.data?.results ?? [];
  const tops = all.filter((c) => !c.parent);
  const repliesTo = (cid: string) => all.filter((c) => c.parent === cid);

  async function like(c: Comment) {
    const cur = likes[c.id] ?? { liked: !!c.liked, n: c.like_count ?? 0 };
    const next = { liked: !cur.liked, n: cur.n + (cur.liked ? -1 : 1) };
    setLikes({ ...likes, [c.id]: next });
    try { await api(`/api/comments/${c.id}/like/`, { method: next.liked ? "PUT" : "DELETE" }); }
    catch { setLikes((l) => ({ ...l, [c.id]: cur })); }
  }

  function reply(c: Comment) {
    setReplyTo({ id: c.parent ?? c.id, name: c.author.display_name });
    field.current?.focus();
  }

  const row = (c: Comment, small = false) => {
    const l = likes[c.id] ?? { liked: !!c.liked, n: c.like_count ?? 0 };
    return (
      <div className="flex gap-3">
        <Avatar name={c.author.display_name} photo={c.author.photo} size={small ? 26 : 32} />
        <div className="min-w-0 flex-1">
          <p className="text-sm"><Link href={`/people/${c.author.id}`} className="font-semibold hover:underline">{c.author.display_name}</Link> <span className="text-slate">· {timeAgo(c.created_at)}</span></p>
          <p className="whitespace-pre-line break-words">{c.text}</p>
          <div className="flex flex-wrap items-center gap-x-4 text-xs font-semibold text-slate">
            {canComment && <button type="button" onClick={() => reply(c)} className="min-h-9 hover:text-ink">Reply</button>}
            {c.author.id === me?.id ? (
              <button type="button" onClick={() => remove(c.id)} className="min-h-9 hover:text-ink">Delete</button>
            ) : (
              <button type="button" onClick={() => setReporting(c.id)} className="inline-flex min-h-9 items-center gap-1 hover:text-ink"><Flag className="size-3.5" aria-hidden />Report</button>
            )}
          </div>
          {reporting === c.id && <ReportForm targetType="comment" targetId={c.id} onClose={() => setReporting(null)} />}
        </div>
        <button type="button" onClick={() => like(c)} disabled={!canComment} aria-pressed={l.liked} aria-label={`${l.liked ? "Unlike" : "Like"} comment (${l.n})`}
          className="flex min-h-11 w-9 shrink-0 flex-col items-center justify-start pt-0.5 text-slate">
          <Heart className={`size-4 ${l.liked ? "fill-orange text-orange" : ""}`} aria-hidden />
          <span className="text-[11px] tabular-nums" aria-hidden>{l.n || ""}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <button type="button" onClick={() => router.back()} className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> Back
      </button>
      <ul><PostCard post={post.data!} full onRemoved={() => router.back()} /></ul>

      <h2 className="pt-2 font-display text-lg font-bold">Comments</h2>
      {comments.loading && !comments.data ? <Spinner /> : comments.data?.results.length === 0 ? (
        <p className="text-slate">No comments yet.</p>
      ) : (
        <ul className="space-y-2">
          {tops.map((c) => (
            <Card as="li" key={c.id}>
              {row(c)}
              {repliesTo(c.id).length > 0 && (
                <ul className="ml-11 mt-3 space-y-3 border-l-2 border-line pl-3">
                  {repliesTo(c.id).map((r) => <li key={r.id}>{row(r, true)}</li>)}
                </ul>
              )}
            </Card>
          ))}
        </ul>
      )}

      {canComment && (
        <div className="sticky bottom-20 space-y-1">
        {replyTo && (
          <p className="flex items-center justify-between rounded-full bg-mist px-4 py-1 text-xs text-slate ring-1 ring-line">
            <span>Replying to <strong className="text-ink">{replyTo.name}</strong></span>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="grid size-9 place-items-center"><X className="size-4" aria-hidden /></button>
          </p>
        )}
        <form onSubmit={send} className="flex gap-2 rounded-full bg-surface p-1.5 shadow-lg ring-1 ring-line">
          <label htmlFor="comment" className="sr-only">Write a comment</label>
          <input ref={field} id="comment" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder={replyTo ? `Reply to ${replyTo.name.split(" ")[0]}…` : "Write a comment…"}
            className="min-h-11 flex-1 rounded-full px-4 focus:outline-none" aria-invalid={!!error} />
          <Button type="submit" busy={busy} disabled={!text.trim()}>Send</Button>
        </form>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </div>
  );
}
