"use client";

import { ChevronLeft, Flag, ImagePlus, Maximize2, Mic, Minus, Phone, Reply, Send, ShieldOff, SmilePlus, Trash2, Video, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useCalls } from "@/components/Calls";
import { REPORT_REASONS } from "@/components/Feed";
import { Lightbox } from "@/components/Lightbox";
import { REACTIONS } from "@/components/Reactions";
import { Avatar, Button, ErrorState, Notice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { ChatMessage, ReactionType, ThreadData } from "@/lib/types";
import { REFRESH } from "@/lib/useBadges";
import { useLoad } from "@/lib/useLoad";

const SWIPE_REPLY = 56; // px a message is dragged right to reply to it
const EMOJI = Object.fromEntries(REACTIONS.map((x) => [x.type, x.emoji])) as Record<ReactionType, string>;
const POLL_MS = 15_000; // low-data: a light check every 15 s, only while the chat is on screen

type Props =
  | { userId: string; variant: "page" }
  | { userId: string; variant: "dock"; onClose: () => void; onMinimize: () => void };

/** One conversation. "page" is the full-screen chat; "dock" is the small Facebook-style window on desktop. */
export function ChatThread(props: Props) {
  const { userId, variant } = props;
  const dock = variant === "dock";
  const router = useRouter();
  const calls = useCalls();
  const thread = useLoad<ThreadData>(`thread-${userId}`, () => api(`/api/conversations/${userId}/`));
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage>();
  const [photo, setPhoto] = useState<{ file: File; url: string; video: boolean }>(); // photo or video to send
  const [viewing, setViewing] = useState<string>(); // full-screen photo
  const picker = useRef<HTMLInputElement>(null);
  const [rec, setRec] = useState<number>(); // seconds recorded so far, while recording
  const recorder = useRef<{ media: MediaRecorder; chunks: Blob[]; started: number; timer: number; send: boolean; reply?: string }>(undefined);
  const box = useRef<HTMLTextAreaElement>(null);
  const swipeStart = useRef<{ x: number; y: number; dx: number }>(undefined);
  const [swipe, setSwipe] = useState<{ id: string; dx: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [reporting, setReporting] = useState<ChatMessage>();
  const [myReaction, setMyReaction] = useState<Record<string, ReactionType | null>>({}); // optimistic, until the next poll
  const [tray, setTray] = useState<string>(); // message whose emoji tray is open
  const [notice, setNotice] = useState<string>();
  const end = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const { reload } = thread;

  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && reload(), POLL_MS);
    return () => clearInterval(t);
  }, [reload]);
  const count = thread.data?.messages.length ?? 0;
  // Loading a thread marks it read on the server, so the unread badge should drop straight away.
  useEffect(() => { if (count) window.dispatchEvent(new Event(REFRESH)); }, [count]);
  useEffect(() => {
    // The dock scrolls its own box; scrollIntoView would also move the page underneath.
    if (dock) scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
    else end.current?.scrollIntoView({ block: "end" });
  }, [count, dock]);

  const t = thread.data;
  const name = t?.user.display_name ?? "Chat";

  const mineOf = (m: ChatMessage) => (m.id in myReaction ? myReaction[m.id] : m.reactions?.find((x) => x.mine)?.type ?? null);
  /** Everyone's reactions on a message, with mine swapped for the optimistic one. */
  const reactionsOf = (m: ChatMessage) => {
    const mine = mineOf(m);
    return [...(m.reactions ?? []).filter((x) => !x.mine).map((x) => x.type), ...(mine ? [mine] : [])];
  };

  /** Pick an emoji; picking the one you already have removes it. */
  async function react(m: ChatMessage, type: ReactionType) {
    if (m.hidden) return;
    setTray(undefined);
    const before = mineOf(m);
    const next = before === type ? null : type;
    setMyReaction((r) => ({ ...r, [m.id]: next }));
    try { await api(`/api/messages/${m.id}/reaction/`, next ? { method: "PUT", body: { type: next } } : { method: "DELETE" }); }
    catch { setMyReaction((r) => ({ ...r, [m.id]: before })); }
  }

  // Voice notes: record with the phone's own recorder, up to 2 minutes, ~32 kbps to save data.
  useEffect(() => () => { const r = recorder.current; if (r) { r.send = false; r.media.stop(); } }, []);

  async function startRecording() {
    setError(undefined);
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setError("Allow the microphone to record a voice note."); return; }
    const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
    const media = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
    const r: NonNullable<typeof recorder.current> = { media, chunks: [], started: Date.now(), timer: 0, send: false };
    media.ondataavailable = (e) => { if (e.data.size) r.chunks.push(e.data); };
    media.onstop = () => {
      window.clearInterval(r.timer);
      stream.getTracks().forEach((t) => t.stop());
      recorder.current = undefined;
      setRec(undefined);
      const seconds = (Date.now() - r.started) / 1000;
      if (r.send && seconds >= 1) void sendVoice(new Blob(r.chunks, { type: media.mimeType }), seconds, r.reply);
    };
    r.timer = window.setInterval(() => {
      const secs = Math.floor((Date.now() - r.started) / 1000);
      setRec(secs);
      if (secs >= 120) stopRecording(true);
    }, 250);
    recorder.current = r;
    media.start();
    setRec(0);
  }

  function stopRecording(send: boolean) {
    const r = recorder.current;
    if (!r || r.media.state === "inactive") return;
    r.send = send;
    r.reply = replyTo?.id;
    r.media.stop();
  }

  async function sendVoice(blob: Blob, seconds: number, reply?: string) {
    setBusy(true);
    try {
      const form = new FormData();
      form.append("audio", blob, "voice");
      form.append("audio_seconds", String(seconds));
      if (reply) form.append("reply_to", reply);
      await api(`/api/conversations/${userId}/`, { method: "POST", form });
      setReplyTo(undefined);
      thread.reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Voice note not sent. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (rec !== undefined) { stopRecording(true); return; }
    if (!text.trim() && !photo) return;
    setBusy(true);
    setError(undefined);
    try {
      if (photo) {
        const form = new FormData();
        form.append(photo.video ? "video" : "image", photo.file);
        form.append("text", text);
        if (replyTo) form.append("reply_to", replyTo.id);
        await api(`/api/conversations/${userId}/`, { method: "POST", form });
        URL.revokeObjectURL(photo.url);
        setPhoto(undefined);
      } else {
        await api(`/api/conversations/${userId}/`, { body: { text, reply_to: replyTo?.id } });
      }
      setText("");
      setReplyTo(undefined);
      thread.reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Not sent. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  async function block() {
    if (!confirm(`Block ${name}? You won't see each other in messages and your connection ends.`)) return;
    try {
      await api("/api/blocks/", { body: { user_id: userId } });
      router.replace("/messages");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
    }
  }

  async function report(reason: string) {
    if (!reporting) return;
    try {
      await api(`/api/messages/${reporting.id}/report/`, { body: { reason } });
      setNotice("Thanks. A moderator will look at this message.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
    } finally {
      setReporting(undefined);
    }
  }

  const header = dock ? (
    <div className="flex items-center gap-2 border-b border-line px-2 py-1.5">
      <Link href={`/people/${userId}`} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 hover:bg-mist">
        {t && <Avatar name={name} photo={t.user.photo} size={32} />}
        <h2 className="truncate text-sm font-bold">{name}</h2>
      </Link>
      {t?.connected && <button type="button" onClick={() => calls.start(t.user, false)} aria-label={`Voice call ${name}`} className="grid size-9 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink"><Phone className="size-4" /></button>}
      {t?.connected && <button type="button" onClick={() => calls.start(t.user, true)} aria-label={`Video call ${name}`} className="grid size-9 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink"><Video className="size-4" /></button>}
      <button type="button" onClick={props.onMinimize} aria-label={`Minimise chat with ${name}`} className="grid size-9 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink"><Minus className="size-4" /></button>
      <Link href={`/messages/${userId}`} aria-label={`Open full chat with ${name}`} className="grid size-9 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink"><Maximize2 className="size-4" /></Link>
      <button type="button" onClick={props.onClose} aria-label={`Close chat with ${name}`} className="grid size-9 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink"><X className="size-4" /></button>
    </div>
  ) : (
    <div className="sticky top-14 z-10 -mx-4 -mt-5 flex items-center gap-3 border-b border-line bg-canvas px-2 py-2 sm:-mx-5 md:top-16 md:-mt-7 md:mx-0 md:px-0">
      <Link href="/messages" aria-label="Back to messages" className="grid size-11 place-items-center rounded-full text-slate hover:bg-mist">
        <ChevronLeft className="size-5" aria-hidden />
      </Link>
      {t && <Avatar name={name} photo={t.user.photo} />}
      <h1 className="flex-1 truncate font-display text-lg font-bold">{name}</h1>
      {t?.connected && (<>
        <button type="button" onClick={() => calls.start(t.user, false)} aria-label={`Voice call ${name}`} className="grid size-11 place-items-center rounded-full text-navy hover:bg-mist"><Phone className="size-5" aria-hidden /></button>
        <button type="button" onClick={() => calls.start(t.user, true)} aria-label={`Video call ${name}`} className="grid size-11 place-items-center rounded-full text-navy hover:bg-mist"><Video className="size-5" aria-hidden /></button>
      </>)}
      {t && <Button variant="danger" size="sm" onClick={block} aria-label="Block this person"><ShieldOff className="size-4" aria-hidden /> Block</Button>}
    </div>
  );

  const body = thread.loading && !t ? <Spinner /> : thread.error && !t ? <ErrorState error={thread.error} onRetry={thread.reload} /> : t && (
    <>
      {notice && <Notice>{notice}</Notice>}
      <ol className="flex flex-1 flex-col gap-2" aria-label="Messages" aria-live="polite">
        {!t.messages.length && <li className="m-auto text-slate">Say hello 👋</li>}
        {t.messages.map((m) => (
          <li key={m.id} className={`group relative flex max-w-[85%] touch-pan-y flex-col ${m.mine ? "self-end items-end" : "self-start items-start"}`}
            onTouchStart={(e) => { if (t.connected && !m.hidden) swipeStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0 }; }}
            onTouchMove={(e) => {
              const s0 = swipeStart.current;
              if (!s0) return;
              const dx = e.touches[0].clientX - s0.x, dy = e.touches[0].clientY - s0.y;
              if (Math.abs(dy) > Math.abs(dx) && !s0.dx) { swipeStart.current = undefined; return; } // scrolling, not swiping
              const d = Math.max(0, Math.min(dx, 80));
              if (d >= SWIPE_REPLY && s0.dx < SWIPE_REPLY) navigator.vibrate?.(10);
              s0.dx = d;
              setSwipe({ id: m.id, dx: d });
            }}
            onTouchEnd={() => {
              if ((swipeStart.current?.dx ?? 0) >= SWIPE_REPLY) { setReplyTo(m); box.current?.focus(); }
              swipeStart.current = undefined;
              setSwipe(undefined);
            }}>
            {swipe?.id === m.id && (
              <Reply className="absolute -left-7 top-2 size-5 text-slate" style={{ opacity: swipe.dx / SWIPE_REPLY }} aria-hidden />
            )}
            <div style={swipe?.id === m.id ? { transform: `translateX(${swipe.dx}px)` } : undefined} onDoubleClick={() => react(m, "love")}
              className={`relative whitespace-pre-line rounded-2xl ${dock ? "px-3 py-1.5 text-sm" : "px-4 py-2"} ${m.hidden ? "italic text-slate ring-1 ring-line" : m.mine ? "bg-navy text-white" : "bg-mist text-ink"} ${reactionsOf(m).length && !m.hidden ? "mb-2" : ""}`}>
              {m.reply_to && !m.hidden && (
                <span className={`mb-1 block border-l-2 border-orange pl-2 text-xs ${m.mine ? "text-white/80" : "text-slate"}`}>
                  <span className="block font-semibold">{m.reply_to.mine ? "You" : name}</span>
                  <span className="line-clamp-2">{m.reply_to.hidden ? "Removed by a moderator" : m.reply_to.text}</span>
                </span>
              )}
              {m.image && !m.hidden && (
                <button type="button" onClick={() => setViewing(m.image!)} className={`block ${m.text ? "mb-1" : ""}`} aria-label="Open photo">
                  {/* eslint-disable-next-line @next/next/no-img-element -- user upload, already resized on the server */}
                  <img src={m.image} alt="" loading="lazy" className="max-h-72 w-auto max-w-full rounded-xl object-cover" />
                </button>
              )}
              {m.video && !m.hidden && (
                <video controls playsInline preload="none" src={m.video} poster={m.video_poster ?? undefined}
                  className={`block max-h-72 w-auto max-w-full rounded-xl bg-black ${m.text ? "mb-1" : ""}`} aria-label="Video" />
              )}
              {!m.hidden && (m.video_state === "processing" || m.video_state === "failed") && (
                <span className={`mb-1 block text-sm ${m.mine ? "text-white/80" : "text-slate"}`}>
                  {m.video_state === "processing" ? "🎬 Getting the video ready…" : "🎬 This video couldn't be sent. Try a shorter one."}
                </span>
              )}
              {m.audio && !m.hidden && (
                <span className={`flex items-center gap-2 ${m.text ? "mb-1" : ""}`}>
                  <audio controls preload="none" src={m.audio} className="h-10 w-52 max-w-full" aria-label="Voice note" />
                  {m.audio_seconds != null && <span className={`text-xs ${m.mine ? "text-white/80" : "text-slate"}`}>{clock(m.audio_seconds)}</span>}
                </span>
              )}
              {m.hidden ? "Removed by a moderator" : m.text}
              {!m.hidden && reactionsOf(m).length > 0 && (
                <span className={`absolute -bottom-2.5 ${m.mine ? "left-2" : "right-2"} flex h-5 items-center gap-0.5 rounded-full bg-surface px-1 text-xs leading-none shadow-sm ring-1 ring-line`}>
                  {[...new Set(reactionsOf(m))].map((x) => <span key={x} aria-hidden>{EMOJI[x]}</span>)}
                  {reactionsOf(m).length > 1 && <span className="text-[10px] text-slate" aria-hidden>2</span>}
                  <span className="sr-only">Reactions: {reactionsOf(m).map((x) => REACTIONS.find((y) => y.type === x)?.label).join(", ")}</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 px-1 text-xs text-slate">
              {timeAgo(m.created_at)}
              {m.mine && m.read && " · Seen"}
              {t.connected && !m.hidden && (
                <button type="button" onClick={() => { setReplyTo(m); box.current?.focus(); }}
                  className="inline-flex min-h-8 items-center gap-1 hover:text-ink" aria-label="Reply to this message">
                  <Reply className="size-3.5" aria-hidden /> Reply
                </button>
              )}
              {!m.hidden && (
                <button type="button" onClick={() => setTray(tray === m.id ? undefined : m.id)} aria-expanded={tray === m.id}
                  className="inline-flex min-h-8 items-center gap-1 hover:text-ink" aria-label="React to this message">
                  {mineOf(m) ? <span aria-hidden>{EMOJI[mineOf(m)!]}</span> : <SmilePlus className="size-3.5" aria-hidden />} React
                </button>
              )}
              {!m.mine && !m.hidden && (
                <button type="button" onClick={() => setReporting(m)} className="inline-flex min-h-8 items-center gap-1 underline" aria-label="Report this message">
                  <Flag className="size-3" aria-hidden /> Report
                </button>
              )}
            </div>
            {tray === m.id && (
              <div role="toolbar" aria-label="Reactions" onKeyDown={(e) => e.key === "Escape" && setTray(undefined)}
                className="mt-1 flex w-max rounded-full bg-surface p-1 shadow-[0_8px_24px_-8px_rgb(10_36_99_/_0.3)] ring-1 ring-line">
                {REACTIONS.map((x) => (
                  <button key={x.type} type="button" onClick={() => react(m, x.type)} aria-label={x.label} aria-pressed={mineOf(m) === x.type}
                    className={`grid size-9 place-items-center rounded-full text-[22px] leading-none hover:bg-mist ${mineOf(m) === x.type ? "bg-mist" : ""}`}>
                    <span aria-hidden>{x.emoji}</span>
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
        <div ref={end} />
      </ol>
      {reporting && (
        <div className="space-y-1 rounded-2xl bg-surface p-3 ring-1 ring-line" role="dialog" aria-label="Report message">
          <p className="font-semibold">What&apos;s wrong with this message?</p>
          {REPORT_REASONS.map(([value, label]) => (
            <button key={value} type="button" onClick={() => report(value)} className="block min-h-11 w-full rounded-xl px-3 text-left hover:bg-mist">{label}</button>
          ))}
          <Button variant="ghost" full onClick={() => setReporting(undefined)}>Cancel</Button>
        </div>
      )}
      {viewing && (
        <Lightbox label="Photo" images={[{ key: viewing, src: viewing, alt: `Photo in your chat with ${name}` }]} index={0}
          onIndex={() => {}} onClose={() => setViewing(undefined)} />
      )}
    </>
  );

  const composer = t && (t.connected ? (
    <form onSubmit={send} className={dock ? "flex flex-wrap items-end gap-2 border-t border-line p-2" : "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 flex flex-wrap items-end gap-2 border-t border-line bg-canvas px-4 py-2.5 sm:-mx-5 sm:px-5 md:bottom-0 md:mx-0 md:border-0 md:px-0"}>
      {replyTo && (
        <div className="flex w-full items-center gap-2 rounded-xl border-l-2 border-orange bg-mist py-1 pl-3 text-sm">
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-ink">Replying to {replyTo.mine ? "yourself" : name}</span>
            <span className="block truncate text-slate">{replyTo.text || (replyTo.audio ? "🎤 Voice note" : replyTo.video_state ? "🎬 Video" : "📷 Photo")}</span>
          </span>
          <button type="button" onClick={() => setReplyTo(undefined)} className="grid size-11 shrink-0 place-items-center text-slate hover:text-ink" aria-label="Cancel reply">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      )}
      {photo && (
        <div className="flex w-full items-center gap-2">
          {photo.video ? <video src={photo.url} muted playsInline className="size-16 rounded-xl bg-black object-cover ring-1 ring-line" aria-label="Video to send" /> : (
            /* eslint-disable-next-line @next/next/no-img-element -- local preview */
            <img src={photo.url} alt="Photo to send" className="size-16 rounded-xl object-cover ring-1 ring-line" />
          )}
          <button type="button" onClick={() => { URL.revokeObjectURL(photo.url); setPhoto(undefined); }}
            className="grid size-11 place-items-center text-slate hover:text-ink" aria-label={photo.video ? "Remove video" : "Remove photo"}>
            <X className="size-4" aria-hidden />
          </button>
        </div>
      )}
      <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,video/*" className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const video = f.type.startsWith("video/");
          if (video ? f.size > 50 * 1024 * 1024 : f.size > 5 * 1024 * 1024) { setError(video ? "Video must be under 50 MB (up to 1 minute)." : "Photo must be under 5 MB."); return; }
          if (photo) URL.revokeObjectURL(photo.url);
          setError(undefined);
          setPhoto({ file: f, url: URL.createObjectURL(f), video });
        }} />
      {rec !== undefined ? (
        <div className={`flex flex-1 items-center gap-2 rounded-2xl border border-line bg-surface pl-3 ${dock ? "min-h-10 text-sm" : "min-h-12"}`} role="status">
          <span className="size-2.5 animate-pulse rounded-full bg-red-600" aria-hidden />
          <span className="flex-1 text-ink">Recording {clock(rec)}</span>
          <button type="button" onClick={() => stopRecording(false)} aria-label="Cancel voice note"
            className="grid size-11 place-items-center text-slate hover:text-ink">
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      ) : (<>
      <button type="button" onClick={() => picker.current?.click()} aria-label="Add a photo or video"
        className={`grid shrink-0 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink ${dock ? "size-10" : "size-12"}`}>
        <ImagePlus className="size-5" aria-hidden />
      </button>
      <label className="flex-1">
        <span className="sr-only">Message {name}</span>
        <textarea ref={box} rows={1} maxLength={2000} required={!photo} value={text} onChange={(e) => setText(e.target.value)} placeholder="Aa"
          onKeyDown={(e) => { if (dock && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
          className={`block w-full resize-none rounded-2xl border border-line bg-surface text-ink placeholder:text-slate focus:border-link focus:outline-none focus:ring-3 focus:ring-orange/25 ${dock ? "max-h-24 min-h-10 px-3 py-2 text-sm" : "max-h-40 min-h-12 resize-y px-4 py-3 text-base"}`} />
      </label>
      {!text.trim() && !photo && typeof MediaRecorder !== "undefined" && (
        <button type="button" onClick={startRecording} disabled={busy} aria-label="Record a voice note"
          className={`grid shrink-0 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink ${dock ? "size-10" : "size-12"}`}>
          <Mic className="size-5" aria-hidden />
        </button>
      )}
      </>)}
      <Button type="submit" busy={busy} aria-label="Send" className={dock ? "min-h-10 px-3" : undefined}><Send className="size-4" aria-hidden /></Button>
    </form>
  ) : (
    <div className={dock ? "p-2" : ""}><Notice>You&apos;re not connected any more, so you can&apos;t send messages.</Notice></div>
  ));

  if (dock) {
    return (
      <section aria-label={`Chat with ${name}`} className="flex h-[26rem] w-[20.5rem] flex-col overflow-hidden rounded-t-2xl bg-surface shadow-[0_12px_40px_-12px_rgb(10_36_99_/_0.35)] ring-1 ring-line">
        {header}
        <div ref={scroller} className="flex flex-1 flex-col gap-2 overflow-y-auto overscroll-contain p-3">{body}</div>
        {error && <div className="px-2"><Notice tone="warn">{error}</Notice></div>}
        {composer}
      </section>
    );
  }
  return (
    <div className="flex min-h-[calc(100dvh-14rem)] flex-col gap-3">
      {header}
      {body}
      {error && <Notice tone="warn">{error}</Notice>}
      {composer}
    </div>
  );
}

function clock(secs: number) {
  return `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, "0")}`;
}
