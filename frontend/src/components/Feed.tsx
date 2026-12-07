"use client";

import { Flag, ImagePlus, Megaphone, MessageCircle, Pin, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { FeedPage, Post, ReactionType } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

import { useAuth } from "./Providers";
import { Avatar, Button, Card, EmptyState, ErrorState, Notice, Spinner, StaleNotice } from "./ui";

const REACTIONS: { type: ReactionType; emoji: string; label: string }[] = [
  { type: "like", emoji: "👍", label: "Like" },
  { type: "love", emoji: "❤️", label: "Love" },
  { type: "pray", emoji: "🙏", label: "Praying" },
  { type: "celebrate", emoji: "🎉", label: "Celebrate" },
];

export const REPORT_REASONS = [
  ["inappropriate", "Inappropriate language or images"],
  ["harassment", "Harassment or bullying"],
  ["dating", "Dating or romantic requests"],
  ["personal_info", "Someone's personal information"],
  ["spam", "Spam, scam or selling"],
  ["other", "Something else"],
] as const;

export function Feed({ feedType, feedId, canAnnounce }: { feedType: Post["feed_type"]; feedId: string; canAnnounce?: boolean }) {
  const key = `${feedType}:${feedId}`;
  const [more, setMore] = useState<{ next: string | null; extra: Post[] }>({ next: null, extra: [] });
  const feed = useLoad<FeedPage>(key, async () => {
    const page = await api<FeedPage>(`/api/posts/?feed_type=${feedType}&feed_id=${feedId}`);
    setMore({ next: page.next, extra: [] });
    return page;
  }, true);
  const [loadingMore, setLoadingMore] = useState(false);

  async function loadMore() {
    if (!more.next) return;
    setLoadingMore(true);
    try {
      const url = new URL(more.next);
      const page = await api<FeedPage>(url.pathname + url.search);
      setMore((m) => ({ next: page.next, extra: [...m.extra, ...page.results] }));
    } finally {
      setLoadingMore(false);
    }
  }

  const posts = [...(feed.data?.pinned ?? []), ...(feed.data?.results ?? []), ...more.extra];

  return (
    <div className="space-y-3">
      <StaleNotice show={feed.stale} />
      <Composer feedType={feedType} feedId={feedId} canAnnounce={canAnnounce} onPosted={feed.reload} />
      {feed.loading && !feed.data ? (
        <Spinner />
      ) : feed.error ? (
        <ErrorState error={feed.error} onRetry={feed.reload} />
      ) : posts.length === 0 ? (
        <EmptyState icon={<MessageCircle className="size-8" />} title="No posts yet" body="Be the first to say hello." />
      ) : (
        <ul className="space-y-3">
          {posts.map((p) => <PostCard key={p.id} post={p} onRemoved={feed.reload} />)}
        </ul>
      )}
      {more.next && <Button variant="ghost" full busy={loadingMore} onClick={loadMore}>Show more</Button>}
    </div>
  );
}

function Composer({ feedType, feedId, canAnnounce, onPosted }: {
  feedType: Post["feed_type"]; feedId: string; canAnnounce?: boolean; onPosted: () => void;
}) {
  const { me } = useAuth();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [announce, setAnnounce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "warn"; text: string }>();
  const fileInput = useRef<HTMLInputElement>(null);

  if (!me || me.status === "pending" || me.status === "suspended") return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(undefined);
    try {
      const form = new FormData();
      form.append("feed_type", feedType);
      form.append("feed_id", feedId);
      form.append("text", text);
      if (announce) form.append("is_announcement", "true");
      files.forEach((f) => form.append("upload_images", f));
      const post = await api<Post>("/api/posts/", { form });
      setText("");
      setFiles([]);
      setAnnounce(false);
      if (post.status === "pending_review") setMsg({ tone: "info", text: "Thanks! A leader will check your post before others see it." });
      onPosted();
    } catch (err) {
      setMsg({ tone: "warn", text: err instanceof ApiError ? err.message : "Couldn't post." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section">
      <form onSubmit={submit} className="space-y-3">
        <label htmlFor="composer" className="sr-only">Write a post</label>
        <textarea id="composer" rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="Share something with the community…"
          className="block w-full resize-none rounded-xl border border-line px-3 py-2 text-base focus:border-navy focus:outline-none" />
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {files.map((f, i) => (
              <li key={i} className="flex items-center gap-1 rounded-full bg-mist px-3 py-1 text-sm">
                {f.name.slice(0, 18)}
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="grid size-6 place-items-center">
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-2">
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden
            onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 4))} />
          <button type="button" onClick={() => fileInput.current?.click()} disabled={files.length >= 4}
            className="grid size-11 place-items-center rounded-full text-slate hover:bg-mist" aria-label="Add photos (up to 4)">
            <ImagePlus className="size-6" aria-hidden />
          </button>
          {canAnnounce && (
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate">
              <input type="checkbox" className="size-5 accent-navy" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} />
              Announcement
            </label>
          )}
          <Button type="submit" className="ml-auto" busy={busy} disabled={!text.trim() && files.length === 0}>Post</Button>
        </div>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      </form>
    </Card>
  );
}

export const TOPIC_LABEL = { study: "Come Follow Me", devotional: "Devotional thought", spotlight: "Member spotlight" } as const;

export function PostCard({ post, onRemoved, full }: { post: Post; onRemoved?: () => void; full?: boolean }) {
  const { me } = useAuth();
  const [p, setP] = useState(post);
  const [reporting, setReporting] = useState(false);

  async function react(type: ReactionType) {
    const removing = p.my_reaction === type;
    const prev = p;
    const counts = { ...p.reactions };
    if (p.my_reaction) counts[p.my_reaction]--;
    if (!removing) counts[type]++;
    setP({ ...p, my_reaction: removing ? null : type, reactions: counts }); // optimistic
    try {
      await api(`/api/posts/${p.id}/reaction/`, removing ? { method: "DELETE" } : { method: "PUT", body: { type } });
    } catch {
      setP(prev);
    }
  }

  async function remove() {
    if (!confirm("Delete this post?")) return;
    await api(`/api/posts/${p.id}/`, { method: "DELETE" });
    onRemoved?.();
  }

  const mine = me?.id === p.author.id;
  const canReact = me?.status === "active" || me?.status === "limited";

  return (
    <Card as="li" className={p.is_announcement ? "ring-2 ring-orange/50" : ""}>
      <div className="flex items-center gap-3">
        <Avatar name={p.author.display_name} photo={p.author.photo} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{p.author.display_name}</p>
          <p className="text-xs text-slate">{timeAgo(p.created_at)}</p>
        </div>
        {p.is_pinned && <Pin className="size-4 text-orange-deep" aria-label="Pinned" />}
        {p.is_announcement && (
          <span className="flex items-center gap-1 rounded-full bg-orange/10 px-2 py-1 text-xs font-semibold text-orange-deep">
            <Megaphone className="size-3.5" aria-hidden /> Announcement
          </span>
        )}
      </div>
      {p.status === "pending_review" && <p className="mt-2 text-xs font-semibold text-orange-deep">Waiting for a leader to approve</p>}
      {p.topic && <p className="mt-3 text-xs font-bold uppercase tracking-wide text-orange-deep">{TOPIC_LABEL[p.topic]}</p>}
      {p.title && <h3 className={`${p.topic ? "mt-0.5" : "mt-3"} font-display text-lg font-bold`}>{p.title}</h3>}
      {p.text && <p className={`mt-3 whitespace-pre-line break-words ${full ? "" : "line-clamp-6"}`}>{p.text}</p>}
      {p.images.length > 0 && (
        <div className={`mt-3 grid gap-1 overflow-hidden rounded-xl ${p.images.length > 1 ? "grid-cols-2" : ""}`}>
          {p.images.map((img) => (
            // eslint-disable-next-line @next/next/no-img-element -- already resized WebP from the API
            <img key={img.url} src={img.url} alt="" width={img.width} height={img.height} loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-1">
        {REACTIONS.map((r) => (
          <button key={r.type} type="button" disabled={!canReact} onClick={() => react(r.type)} aria-pressed={p.my_reaction === r.type}
            aria-label={`${r.label} (${p.reactions[r.type]})`}
            className={`flex min-h-9 items-center gap-1 rounded-full px-2.5 text-sm ${p.my_reaction === r.type ? "bg-navy/10 font-semibold" : "hover:bg-mist"}`}>
            <span aria-hidden>{r.emoji}</span>{p.reactions[r.type] > 0 && <span>{p.reactions[r.type]}</span>}
          </button>
        ))}
        {!full && (
          <Link href={`/posts/${p.id}`} className="ml-auto flex min-h-9 items-center gap-1 rounded-full px-2.5 text-sm text-slate hover:bg-mist">
            <MessageCircle className="size-4" aria-hidden /> {p.comment_count}<span className="sr-only"> comments</span>
          </Link>
        )}
        {mine ? (
          <button type="button" onClick={remove} className={`min-h-9 rounded-full px-2.5 text-sm text-slate hover:bg-mist ${full ? "ml-auto" : ""}`}>Delete</button>
        ) : (
          <button type="button" onClick={() => setReporting(true)} aria-label="Report post" className={`grid size-9 place-items-center rounded-full text-slate hover:bg-mist ${full ? "ml-auto" : ""}`}>
            <Flag className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {reporting && <ReportForm targetType="post" targetId={p.id} onClose={() => setReporting(false)} />}
    </Card>
  );
}

export function ReportForm({ targetType, targetId, onClose }: { targetType: "post" | "comment"; targetId: string; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();

  async function send() {
    setBusy(true);
    try {
      await api("/api/reports/", { body: { target_type: targetType, target_id: targetId, reason } });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't send the report.");
    } finally {
      setBusy(false);
    }
  }

  if (done) return <div className="mt-3"><Notice>Thanks. A leader will review this and let you know.</Notice></div>;
  return (
    <fieldset className="mt-3 space-y-2 rounded-xl bg-mist p-3">
      <legend className="sr-only">Why are you reporting this?</legend>
      <p className="text-sm font-semibold">Why are you reporting this?</p>
      {REPORT_REASONS.map(([value, label]) => (
        <label key={value} className="flex min-h-10 items-center gap-3 text-sm">
          <input type="radio" name={`reason-${targetId}`} value={value} checked={reason === value} onChange={() => setReason(value)} className="size-5 accent-navy" />
          {label}
        </label>
      ))}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <Button busy={busy} disabled={!reason} onClick={send}>Send report</Button>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </fieldset>
  );
}
