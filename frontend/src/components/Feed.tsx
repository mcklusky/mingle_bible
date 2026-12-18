"use client";

import { Flag, ImagePlus, Megaphone, MessageCircle, Pin, SendHorizontal, Share2, X } from "lucide-react";
import Link from "next/link";
import { Children, Fragment, useCallback, useRef, useState } from "react";

import { api, ApiError } from "@/lib/api";
import { shrinkImage } from "@/lib/shrinkImage";
import { timeAgo } from "@/lib/format";
import type { Comment, FeedPage, Post, ReactionType, ReportTarget } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

import { useAuth } from "./Providers";
import { PhotoCollage } from "./PhotoCollage";
import { REACTIONS, ReactionButton, ReactionSummary } from "./Reactions";
import { Avatar, Button, Card, EmptyState, ErrorState, Notice, Spinner, StaleNotice } from "./ui";


export const REPORT_REASONS = [
  ["inappropriate", "Inappropriate language or images"],
  ["harassment", "Harassment or bullying"],
  ["dating", "Dating or romantic requests"],
  ["personal_info", "Someone's personal information"],
  ["spam", "Spam, scam or selling"],
  ["other", "Something else"],
] as const;

/** `extra` cards (e.g. People you may know, news) go one after every second post; any left over follow the last post. */
export function Feed({ feedType, feedId, canAnnounce, startAnnounce, extra }: { feedType: Post["feed_type"]; feedId: string; canAnnounce?: boolean; startAnnounce?: boolean; extra?: React.ReactNode }) {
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
  const extras = Children.toArray(extra);
  const between = (i: number) => (i % 2 === 1 ? extras[(i - 1) / 2] : undefined); // after posts 2, 4, 6…
  const leftover = extras.slice(Math.floor(posts.length / 2));

  return (
    <div className="space-y-3">
      <StaleNotice show={feed.stale} />
      <Composer feedType={feedType} feedId={feedId} canAnnounce={canAnnounce} startAnnounce={startAnnounce} onPosted={feed.reload} />
      {feed.loading && !feed.data ? (
        <Spinner />
      ) : feed.error ? (
        <ErrorState error={feed.error} onRetry={feed.reload} />
      ) : posts.length === 0 ? (
        <>
          <EmptyState icon={<MessageCircle className="size-8" />} title="No posts yet" body="Be the first to say hello." />
          {extras}
        </>
      ) : (
        <ul className="space-y-3">
          {posts.map((p, i) => (
            <Fragment key={p.id}>
              <PostCard post={p} onRemoved={feed.reload} />
              {between(i) && <li className="empty:hidden">{between(i)}</li>}
            </Fragment>
          ))}
          {leftover.map((x, k) => <li key={k} className="empty:hidden">{x}</li>)}
        </ul>
      )}
      {more.next && <Button variant="ghost" full busy={loadingMore} onClick={loadMore}>Show more</Button>}
    </div>
  );
}

function Composer({ feedType, feedId, canAnnounce, startAnnounce, onPosted }: {
  feedType: Post["feed_type"]; feedId: string; canAnnounce?: boolean; startAnnounce?: boolean; onPosted: () => void;
}) {
  const { me } = useAuth();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [announce, setAnnounce] = useState(Boolean(canAnnounce && startAnnounce));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "warn"; text: string }>();
  const [open, setOpen] = useState(Boolean(canAnnounce && startAnnounce));
  const fileInput = useRef<HTMLInputElement>(null);
  // From Leader tools' "New announcement": bring the box into view, ready to type.
  const box = useCallback((el: HTMLTextAreaElement | null) => {
    if (el && canAnnounce && startAnnounce) { el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); }
  }, [canAnnounce, startAnnounce]);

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
      for (const f of await Promise.all(files.map((f) => shrinkImage(f, 1280)))) form.append("upload_images", f);
      const post = await api<Post>("/api/posts/", { form });
      setText("");
      setFiles([]);
      setAnnounce(false);
      setOpen(false);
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
        <div className="flex items-start gap-3">
          <Avatar name={me.display_name || me.first_name} photo={me.photo} />
          <label htmlFor="composer" className="sr-only">Write a post</label>
          <textarea ref={box} id="composer" rows={open || text ? 3 : 1} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} onFocus={() => setOpen(true)}
            placeholder={`What's on your mind, ${(me.first_name || me.display_name).split(" ")[0]}?`}
            className={`${open || text ? "" : "overflow-hidden text-ellipsis whitespace-nowrap"} block min-h-11 w-full resize-none rounded-2xl border border-line bg-canvas px-4 py-2.5 text-base text-ink placeholder:text-slate transition-colors focus:border-link focus:bg-surface focus:outline-none focus:ring-3 focus:ring-orange/25`} />
        </div>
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
        <div className={`flex items-center gap-2 border-t border-line pt-2 ${open || text || files.length ? "" : "hidden"}`}>
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden
            onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 4))} />
          <button type="button" onClick={() => fileInput.current?.click()} disabled={files.length >= 4}
            className="grid size-11 place-items-center rounded-full text-slate hover:bg-mist" aria-label="Add photos (up to 4)">
            <ImagePlus className="size-6" aria-hidden />
          </button>
          {canAnnounce && (
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate">
              <input type="checkbox" className="size-5 accent-orange" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} />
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
  const [comments, setComments] = useState<Comment[]>(post.latest_comments ?? []);
  const [reply, setReply] = useState("");
  const [replyError, setReplyError] = useState<string>();
  const [shared, setShared] = useState(false);
  const replyInput = useRef<HTMLInputElement>(null);

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!reply.trim()) return;
    setReplyError(undefined);
    try {
      const c = await api<Comment>(`/api/posts/${p.id}/comments/`, { body: { text: reply.trim() } });
      setComments([...comments, c].slice(-3));
      setP({ ...p, comment_count: p.comment_count + 1 });
      setReply("");
    } catch (err) {
      setReplyError(err instanceof ApiError ? err.message : "Couldn't send your comment.");
    }
  }

  async function share() {
    const url = `${location.origin}/posts/${p.id}`;
    try {
      if (navigator.share) await navigator.share({ title: p.title || "Mingle Bible", url });
      else { await navigator.clipboard.writeText(url); setShared(true); setTimeout(() => setShared(false), 2000); }
    } catch { /* share sheet dismissed */ }
  }

  async function react(type: ReactionType) {
    const removing = p.my_reaction === type;
    const prev = p;
    const counts = { ...p.reactions };
    if (p.my_reaction) counts[p.my_reaction] = (counts[p.my_reaction] ?? 1) - 1;
    if (!removing) counts[type] = (counts[type] ?? 0) + 1; // ?? 0: feeds cached before new types existed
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
  const totalReactions = REACTIONS.reduce((n, r) => n + (p.reactions[r.type] ?? 0), 0);

  return (
    <Card as="li" className={p.is_announcement ? "ring-2 ring-orange/50" : ""}>
      <div className="flex items-center gap-3">
        <Link href={`/people/${p.author.id}`} aria-label={`View ${p.author.display_name}'s profile`} className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange">
          <Avatar name={p.author.display_name} photo={p.author.photo} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={`/people/${p.author.id}`} className="truncate font-semibold hover:underline">{p.author.display_name}</Link>
          <p className="text-xs text-slate">{timeAgo(p.created_at)}{p.topic && <> · {TOPIC_LABEL[p.topic]}</>}</p>
        </div>
        {p.is_pinned && <Pin className="size-4 text-orange-deep" aria-label="Pinned" />}
        {p.is_announcement && (
          <span className="flex items-center gap-1 rounded-full bg-orange/10 px-2 py-1 text-xs font-semibold text-orange-deep">
            <Megaphone className="size-3.5" aria-hidden /> Announcement
          </span>
        )}
      </div>
      {p.status === "pending_review" && <p className="mt-2 text-xs font-semibold text-orange-deep">Waiting for a leader to approve</p>}
      {p.title && <h3 className={`mt-3 font-display text-lg font-bold`}>{p.title}</h3>}
      {p.text && <p className={`mt-3 whitespace-pre-line break-words ${full ? "" : "line-clamp-6"}`}>{p.text}</p>}
      <PhotoCollage images={p.images} author={p.author} />
      <div className="-mx-1 mt-3 flex items-center gap-1 border-t border-line pt-2 text-slate">
        <ReactionButton mine={p.my_reaction} count={totalReactions} compact disabled={!canReact} onReact={react} />
        {!full && canReact && p.status === "visible" && (
          <button type="button" onClick={() => replyInput.current?.focus()} className="flex min-h-10 flex-none items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
            <MessageCircle className="size-[18px] shrink-0" aria-hidden /> <span>{p.comment_count ? Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(p.comment_count) : "Comment"}</span>
          </button>
        )}
        <button type="button" onClick={share} aria-label={shared ? "Copied" : "Share"} className="flex min-h-10 flex-none items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
          <Share2 className="size-[18px] shrink-0" aria-hidden /> <span className="hidden sm:inline">{shared ? "Copied" : "Share"}</span>
        </button>
        <span className="flex items-center">
          {mine ? (
            <button type="button" onClick={remove} className="min-h-10 rounded-lg px-2 text-sm text-slate hover:bg-mist hover:text-ink">Delete</button>
          ) : (
            <button type="button" onClick={() => setReporting(true)} aria-label="Report post" className="grid size-10 place-items-center rounded-lg text-slate hover:bg-mist hover:text-ink">
              <Flag className="size-4" aria-hidden />
            </button>
          )}
        </span>
        <span className="ml-auto shrink-0 pl-1 text-sm"><ReactionSummary counts={p.reactions} mine={p.my_reaction} compact /></span>
      </div>
      {!full && (
        <div className="mt-1 space-y-2">
          {comments.length > 0 && (
            <Link href={`/posts/${p.id}`} className="flex min-h-11 items-center text-sm font-semibold text-slate hover:text-ink">
              {p.comment_count > comments.length ? `View all ${p.comment_count} comments` : "Reply or like comments"}
            </Link>
          )}
          {comments.length > 0 && (
            <ul className="space-y-2">
              {comments.map((c) => (
                <li key={c.id} className="flex items-start gap-2">
                  <Avatar name={c.author.display_name} photo={c.author.photo} size={28} />
                  <div className="min-w-0 rounded-2xl bg-mist px-3 py-2">
                    <Link href={`/people/${c.author.id}`} className="text-sm font-semibold hover:underline">{c.author.display_name}</Link>
                    <p className="whitespace-pre-line break-words text-sm">{c.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {canReact && p.status === "visible" && me && (
            <form onSubmit={sendReply} className="flex items-center gap-2">
              <Avatar name={me.display_name || me.first_name} photo={me.photo} size={28} />
              <label htmlFor={`reply-${p.id}`} className="sr-only">Write a comment</label>
              <input id={`reply-${p.id}`} ref={replyInput} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={1000}
                placeholder="Write a comment…" className="min-h-10 flex-1 rounded-full border border-line bg-canvas/70 px-4 text-sm text-ink placeholder:text-slate focus:border-orange focus:outline-none focus:ring-0 focus-visible:outline-none" />
              <button type="submit" disabled={!reply.trim()} aria-label="Send comment" className="grid size-10 place-items-center rounded-full text-orange-deep hover:bg-mist disabled:opacity-40">
                <SendHorizontal className="size-5" aria-hidden />
              </button>
            </form>
          )}
          {replyError && <p role="alert" className="text-sm text-red-300">{replyError}</p>}
        </div>
      )}
      {reporting && <ReportForm targetType="post" targetId={p.id} onClose={() => setReporting(false)} />}
    </Card>
  );
}

export function ReportForm({ targetType, targetId, onClose }: { targetType: ReportTarget; targetId: string; onClose: () => void }) {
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
          <input type="radio" name={`reason-${targetId}`} value={value} checked={reason === value} onChange={() => setReason(value)} className="size-5 accent-orange" />
          {label}
        </label>
      ))}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <div className="flex gap-2">
        <Button busy={busy} disabled={!reason} onClick={send}>Send report</Button>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </fieldset>
  );
}
