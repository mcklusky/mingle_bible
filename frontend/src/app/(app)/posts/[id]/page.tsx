"use client";

import { ChevronLeft, Flag } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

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

  if (post.loading && !post.data) return <Spinner />;
  if (post.error) return <ErrorState error={post.error} onRetry={post.reload} />;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/posts/${id}/comments/`, { body: { text } });
      setText("");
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
          {comments.data?.results.map((c) => (
            <Card as="li" key={c.id} className="flex gap-3">
              <Avatar name={c.author.display_name} photo={c.author.photo} size={32} />
              <div className="min-w-0 flex-1">
                <p className="text-sm"><Link href={`/people/${c.author.id}`} className="font-semibold hover:underline">{c.author.display_name}</Link> <span className="text-slate">· {timeAgo(c.created_at)}</span></p>
                <p className="whitespace-pre-line break-words">{c.text}</p>
                {reporting === c.id && <ReportForm targetType="comment" targetId={c.id} onClose={() => setReporting(null)} />}
              </div>
              {c.author.id === me?.id ? (
                <button type="button" onClick={() => remove(c.id)} className="min-h-9 self-start text-sm text-slate">Delete</button>
              ) : (
                <button type="button" onClick={() => setReporting(c.id)} aria-label="Report comment" className="grid size-9 place-items-center self-start text-slate">
                  <Flag className="size-4" aria-hidden />
                </button>
              )}
            </Card>
          ))}
        </ul>
      )}

      {canComment && (
        <form onSubmit={send} className="sticky bottom-20 flex gap-2 rounded-full bg-surface p-1.5 shadow-lg ring-1 ring-line">
          <label htmlFor="comment" className="sr-only">Write a comment</label>
          <input id="comment" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Write a comment…"
            className="min-h-11 flex-1 rounded-full px-4 focus:outline-none" aria-invalid={!!error} />
          <Button type="submit" busy={busy} disabled={!text.trim()}>Send</Button>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </div>
  );
}
