"use client";

import { Clapperboard, Flag, Heart, Loader2, MessageCircle, Plus, Send, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { ReportForm } from "@/components/Feed";
import { useAuth } from "@/components/Providers";
import { Avatar, Button, EmptyState, ErrorState, Notice, Spinner } from "@/components/ui";
import { api, ApiError, uploadWithProgress } from "@/lib/api";
import type { UUID } from "@/lib/types";

type Reel = {
  id: UUID; author: { id: UUID; display_name: string; photo: string | null }; text: string;
  video: string | null; poster: string | null; duration: number | null;
  state: "processing" | "ready" | "failed"; fail_reason: string; status: string;
  like_count: number; comment_count: number; liked: boolean; created_at: string;
};
type ReelComment = { id: UUID; author: Reel["author"]; text: string; parent: UUID | null; like_count: number; liked: boolean; created_at: string };
type Page = { results: Reel[]; next: string | null };

const MAX_SECONDS = 30;
const MAX_MB = 100;

export default function ReelsPage() {
  const { me } = useAuth();
  const [reels, setReels] = useState<Reel[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<ApiError>();
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string>();
  const loadingMore = useRef(false);

  const loadMore = useCallback((before: string) => api<Page>(`/api/reels/?before=${encodeURIComponent(before)}`).then((page) => {
    setReels((old) => [...old, ...page.results.filter((r) => !old.some((o) => o.id === r.id))]);
    setNext(page.next);
  }), []);

  useEffect(() => {
    api<Page>("/api/reels/").then(
      (page) => { setReels(page.results); setNext(page.next); setState("ready"); },
      (e) => { setError(e instanceof ApiError ? e : new ApiError(0, null)); setState("error"); },
    );
  }, []);

  useEffect(() => {
    if (next && active >= reels.length - 3 && !loadingMore.current) {
      loadingMore.current = true;
      loadMore(next).catch(() => {}).finally(() => { loadingMore.current = false; });
    }
  }, [active, next, reels.length, loadMore]);

  if (!me) return null;
  const canPost = me.status === "active" || me.status === "limited";

  return (
    <div className="relative -mx-4 -mt-5 sm:-mx-5 md:mx-auto md:mt-0 md:max-w-md">
      {canPost && (
        <button type="button" onClick={() => setAdding(true)}
          className="absolute right-3 top-3 z-20 flex min-h-11 items-center gap-1.5 rounded-full bg-orange px-4 text-sm font-bold text-on-accent shadow-lg">
          <Plus className="size-4" strokeWidth={3} aria-hidden /> New reel
        </button>
      )}
      {notice && <div className="absolute inset-x-3 top-16 z-20"><Notice>{notice}</Notice></div>}
      <h1 className="sr-only">Reels</h1>
      {state === "loading" ? <div className="p-4"><Spinner /></div> : state === "error" ? (
        <div className="p-4"><ErrorState error={error!} onRetry={() => location.reload()} /></div>
      ) : reels.length === 0 ? (
        <div className="p-4 pt-20">
          <EmptyState icon={<Clapperboard />} title="No reels yet" body="Share a short video from a devotional, service project or activity. Up to 30 seconds." />
        </div>
      ) : (
        <div className="h-[calc(100dvh-7.5rem-env(safe-area-inset-bottom))] snap-y snap-mandatory overflow-y-auto overscroll-contain bg-black md:h-[calc(100dvh-6rem)] md:rounded-2xl">
          {reels.map((r, i) => (
            <ReelSlide key={r.id} reel={r} index={i} active={i === active} muted={muted} mine={r.author.id === me.id}
              onVisible={setActive} onToggleMute={() => setMuted(!muted)}
              onChange={(nr) => setReels((all) => (nr ? all.map((x) => (x.id === nr.id ? nr : x)) : all.filter((x) => x.id !== r.id)))} />
          ))}
        </div>
      )}
      {adding && (
        <AddReel onClose={() => setAdding(false)} onUploaded={(r) => {
          setAdding(false);
          setReels((all) => [r, ...all]);
          setNotice("Uploaded! We're getting your reel ready. It shows for everyone in about a minute.");
          setTimeout(() => setNotice(undefined), 6000);
        }} />
      )}
    </div>
  );
}

function ReelSlide({ reel, index, active, muted, mine, onVisible, onToggleMute, onChange }: {
  reel: Reel; index: number; active: boolean; muted: boolean; mine: boolean;
  onVisible: (i: number) => void; onToggleMute: () => void; onChange: (r: Reel | null) => void;
}) {
  const box = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [reporting, setReporting] = useState(false);
  const [commenting, setCommenting] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && onVisible(index), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [index, onVisible]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (active && !commenting) v.play().catch(() => {}); // autoplay can be refused; the tap-to-play below still works
    else v.pause();
  }, [active, commenting]);

  async function like() {
    const liked = !reel.liked;
    onChange({ ...reel, liked, like_count: reel.like_count + (liked ? 1 : -1) });
    try { await api(`/api/reels/${reel.id}/like/`, { method: liked ? "PUT" : "DELETE" }); }
    catch { onChange(reel); }
  }

  async function remove() {
    if (!confirm("Delete this reel?")) return;
    await api(`/api/reels/${reel.id}/`, { method: "DELETE" });
    onChange(null);
  }

  return (
    <section ref={box} aria-label={`Reel by ${reel.author.display_name}`} className="relative flex h-full snap-start snap-always items-center justify-center text-white">
      {reel.state === "ready" && reel.video ? (
        <video ref={video} src={reel.video} poster={reel.poster ?? undefined} muted={muted} loop playsInline
          preload={active ? "auto" : "none"} className="h-full w-full object-contain"
          onClick={(e) => (e.currentTarget.paused ? e.currentTarget.play() : e.currentTarget.pause())} />
      ) : (
        <div className="max-w-xs px-6 text-center">
          {reel.state === "failed" ? (
            <><p className="font-semibold">This reel couldn&apos;t be posted</p><p className="mt-1 text-sm text-white/75">{reel.fail_reason}</p></>
          ) : (
            <><Loader2 className="mx-auto size-8 animate-spin" aria-hidden /><p className="mt-3 font-semibold">Getting your reel ready…</p><p className="mt-1 text-sm text-white/75">It usually takes about a minute. Come back shortly to see it.</p></>
          )}
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent px-4 pb-5 pt-16">
        <div className="flex items-center gap-2 pr-16">
          <Avatar name={reel.author.display_name} photo={reel.author.photo} size={32} />
          <p className="truncate text-sm font-semibold">{reel.author.display_name}</p>
        </div>
        {reel.text && <p className="mt-2 line-clamp-3 pr-16 text-sm text-white/90">{reel.text}</p>}
        {reel.status === "pending_review" && <p className="mt-2 text-xs text-white/75">Waiting for a leader to check it before others see it.</p>}
      </div>

      <div className="absolute bottom-6 right-2 flex flex-col items-center gap-3">
        {reel.state === "ready" && (
          <button type="button" onClick={like} aria-pressed={reel.liked} aria-label={reel.liked ? "Unlike" : "Like"}
            className="grid size-12 place-items-center rounded-full bg-black/35 backdrop-blur">
            <Heart className={`size-6 ${reel.liked ? "fill-orange text-orange" : ""}`} aria-hidden />
          </button>
        )}
        {reel.state === "ready" && <span className="-mt-2 text-xs font-semibold tabular-nums">{reel.like_count}</span>}
        {reel.state === "ready" && reel.status === "visible" && (
          <>
            <button type="button" onClick={() => setCommenting(true)} aria-label={`Comments (${reel.comment_count})`} className="grid size-12 place-items-center rounded-full bg-black/35 backdrop-blur">
              <MessageCircle className="size-6" aria-hidden />
            </button>
            <span className="-mt-2 text-xs font-semibold tabular-nums" aria-hidden>{reel.comment_count}</span>
          </>
        )}
        <button type="button" onClick={onToggleMute} aria-label={muted ? "Turn sound on" : "Mute"} className="grid size-12 place-items-center rounded-full bg-black/35 backdrop-blur">
          {muted ? <VolumeX className="size-6" aria-hidden /> : <Volume2 className="size-6" aria-hidden />}
        </button>
        {mine ? (
          <button type="button" onClick={remove} aria-label="Delete this reel" className="grid size-12 place-items-center rounded-full bg-black/35 backdrop-blur"><Trash2 className="size-5" aria-hidden /></button>
        ) : (
          <button type="button" onClick={() => setReporting(true)} aria-label="Report this reel" className="grid size-12 place-items-center rounded-full bg-black/35 backdrop-blur"><Flag className="size-5" aria-hidden /></button>
        )}
      </div>

      {reporting && (
        <div className="absolute inset-x-3 top-16 z-10 rounded-2xl bg-surface p-1 text-ink">
          <ReportForm targetType="reel" targetId={reel.id} onClose={() => setReporting(false)} />
        </div>
      )}
      {commenting && (
        <Comments reel={reel} onClose={() => setCommenting(false)} onCount={(n) => onChange({ ...reel, comment_count: n })} />
      )}
    </section>
  );
}

/** Read a picked video's length in the browser, so too-long clips are stopped before a big upload. */
function videoSeconds(file: File): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(v.duration); };
    v.onerror = () => { URL.revokeObjectURL(url); resolve(NaN); }; // unknown: the server checks again
    v.src = url;
  });
}

function AddReel({ onClose, onUploaded }: { onClose: () => void; onUploaded: (r: Reel) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  async function pick(f: File | undefined) {
    setError(undefined);
    setFile(null);
    if (!f) return;
    if (!f.type.startsWith("video/")) return setError("Choose a video.");
    if (f.size > MAX_MB * 1024 * 1024) return setError(`That video is over ${MAX_MB} MB. Record a shorter one.`);
    const seconds = await videoSeconds(f);
    if (seconds > MAX_SECONDS + 1) return setError(`That video is ${Math.round(seconds)} seconds. Reels can be up to ${MAX_SECONDS} seconds — trim it on your phone first.`);
    setFile(f);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError(undefined);
    setProgress(0);
    const form = new FormData();
    form.append("upload", file);
    form.append("text", text);
    try {
      onUploaded(await uploadWithProgress<Reel>("/api/reels/", form, setProgress));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed. Check your connection and try again.");
      setProgress(null);
    }
  }

  const uploading = progress !== null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="new-reel" className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={uploading ? undefined : onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="w-full max-w-md space-y-4 rounded-t-3xl bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 id="new-reel" className="font-display text-lg font-bold">New reel</h2>
          <button type="button" onClick={onClose} disabled={uploading} aria-label="Close" className="grid size-11 place-items-center rounded-full hover:bg-mist"><X className="size-5" aria-hidden /></button>
        </div>
        <input ref={input} type="file" accept="video/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <Button type="button" variant="secondary" full onClick={() => input.current?.click()} disabled={uploading}>
          <Clapperboard className="size-5" aria-hidden /> {file ? `Chosen: ${file.name.slice(0, 24)}` : "Choose or record a video"}
        </Button>
        <p className="text-sm text-slate">Up to {MAX_SECONDS} seconds. We shrink it so it uses little data to watch.</p>
        <div>
          <label htmlFor="reel-text" className="block text-sm font-semibold">Caption <span className="font-normal text-slate">(optional)</span></label>
          <textarea id="reel-text" rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} disabled={uploading}
            className="mt-1.5 block w-full resize-none rounded-xl border border-line bg-surface px-4 py-2.5 text-base focus:border-link focus:outline-none focus:ring-3 focus:ring-orange/25" />
        </div>
        {uploading && (
          <div role="progressbar" aria-label="Uploading" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-2 overflow-hidden rounded-full bg-mist"><div className="h-full rounded-full bg-orange transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
            <p className="mt-1 text-sm text-slate">Uploading… {Math.round(progress * 100)}%. Keep this screen open.</p>
          </div>
        )}
        {error && <Notice tone="warn">{error}</Notice>}
        <Button type="submit" variant="accent" full busy={uploading} disabled={!file}>Share reel</Button>
      </form>
    </div>
  );
}

/** Comments drawer over the bottom of the reel (the video pauses while it's open). */
function Comments({ reel, onClose, onCount }: { reel: Reel; onClose: () => void; onCount: (n: number) => void }) {
  const { me } = useAuth();
  const [list, setList] = useState<ReelComment[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [reporting, setReporting] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<ReelComment[]>(`/api/reels/${reel.id}/comments/`).then(setList, () => setError("Couldn't load comments."));
  }, [reel.id]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      const c = await api<ReelComment>(`/api/reels/${reel.id}/comments/`, { body: { text: text.trim(), parent: replyTo?.id ?? null } });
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
    await api(`/api/reels/comments/${id}/`, { method: "DELETE" });
    const next = (list ?? []).filter((c) => c.id !== id && c.parent !== id); // a comment's replies go with it
    setList(next);
    onCount(next.length);
  }

  async function like(c: ReelComment) {
    const liked = !c.liked;
    const swap = (x: ReelComment) => setList((all) => all?.map((y) => (y.id === x.id ? x : y)) ?? null);
    swap({ ...c, liked, like_count: c.like_count + (liked ? 1 : -1) });
    try { await api(`/api/reels/comments/${c.id}/like/`, { method: liked ? "PUT" : "DELETE" }); }
    catch { swap(c); }
  }

  function reply(c: ReelComment) {
    setReplyTo({ id: c.parent ?? c.id, name: c.author.display_name });
    field.current?.focus();
  }

  const tops = (list ?? []).filter((c) => !c.parent);
  const repliesTo = (id: string) => (list ?? []).filter((c) => c.parent === id);

  const row = (c: ReelComment, small = false) => (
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
        {reporting === c.id && <ReportForm targetType="reel_cmt" targetId={c.id} onClose={() => setReporting(null)} />}
      </div>
      <button type="button" onClick={() => like(c)} aria-pressed={c.liked} aria-label={`${c.liked ? "Unlike" : "Like"} comment (${c.like_count})`}
        className="flex min-h-11 w-9 shrink-0 flex-col items-center justify-start pt-0.5 text-slate">
        <Heart className={`size-4 ${c.liked ? "fill-orange text-orange" : ""}`} aria-hidden />
        <span className="text-[11px] tabular-nums" aria-hidden>{c.like_count || ""}</span>
      </button>
    </div>
  );

  return (
    <div role="dialog" aria-modal="true" aria-labelledby={`comments-${reel.id}`} className="absolute inset-0 z-20 flex flex-col justify-end bg-black/40" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[70%] flex-col rounded-t-3xl bg-surface text-ink">
        <div className="flex items-center justify-between border-b border-line px-4 py-2">
          <h2 id={`comments-${reel.id}`} className="font-display text-base font-bold">Comments{list ? ` (${list.length})` : ""}</h2>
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
          <label htmlFor={`reel-comment-${reel.id}`} className="sr-only">Write a comment</label>
          <input ref={field} id={`reel-comment-${reel.id}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={replyTo ? `Reply to ${replyTo.name.split(" ")[0]}…` : "Add a comment…"} autoComplete="off"
            className="block min-h-11 flex-1 rounded-full border border-line bg-canvas px-4 text-base focus:border-link focus:outline-none focus:ring-3 focus:ring-orange/25" />
          <button type="submit" disabled={busy || !text.trim()} aria-label="Send comment" className="grid size-11 place-items-center rounded-full bg-orange text-on-accent disabled:opacity-50">
            <Send className="size-5" aria-hidden />
          </button>
        </form>
      </div>
    </div>
  );
}
