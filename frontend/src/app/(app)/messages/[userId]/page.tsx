"use client";

import { ChevronLeft, Flag, Send, ShieldOff } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { REPORT_REASONS } from "@/components/Feed";
import { Avatar, Button, ErrorState, Notice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { ChatMessage, ThreadData } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const POLL_MS = 15_000; // low-data: a light check every 15 s, only while the chat is on screen

export default function ThreadPage() {
  const { userId } = useParams<{ userId: string }>();
  const router = useRouter();
  const thread = useLoad<ThreadData>(`thread-${userId}`, () => api(`/api/conversations/${userId}/`));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [reporting, setReporting] = useState<ChatMessage>();
  const [notice, setNotice] = useState<string>();
  const end = useRef<HTMLDivElement>(null);
  const { reload } = thread;

  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && reload(), POLL_MS);
    return () => clearInterval(t);
  }, [reload]);
  const count = thread.data?.messages.length ?? 0;
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [count]);

  if (thread.loading && !thread.data) return <Spinner />;
  if (thread.error) return <ErrorState error={thread.error} onRetry={thread.reload} />;
  const t = thread.data!;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/conversations/${userId}/`, { body: { text } });
      setText("");
      thread.reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Not sent. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  async function block() {
    if (!confirm(`Block ${t.user.display_name}? You won't see each other in messages and your connection ends.`)) return;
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

  return (
    <div className="flex min-h-[calc(100dvh-14rem)] flex-col gap-3">
      <div className="flex items-center gap-3">
        <Link href="/messages" aria-label="Back to messages" className="grid size-11 place-items-center rounded-full text-slate hover:bg-navy/5">
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <Avatar name={t.user.display_name} photo={t.user.photo} />
        <h1 className="flex-1 truncate font-display text-lg font-bold">{t.user.display_name}</h1>
        <Button variant="ghost" onClick={block} aria-label="Block this person"><ShieldOff className="size-4" aria-hidden /> Block</Button>
      </div>
      {notice && <Notice>{notice}</Notice>}

      <ol className="flex flex-1 flex-col gap-2" aria-label="Messages" aria-live="polite">
        {!t.messages.length && <li className="m-auto text-slate">Say hello 👋</li>}
        {t.messages.map((m) => (
          <li key={m.id} className={`group flex max-w-[85%] flex-col ${m.mine ? "self-end items-end" : "self-start items-start"}`}>
            <div className={`whitespace-pre-line rounded-2xl px-4 py-2 ${m.hidden ? "italic text-slate ring-1 ring-line" : m.mine ? "bg-navy text-white" : "bg-surface text-ink"}`}>
              {m.hidden ? "Removed by a moderator" : m.text}
            </div>
            <div className="flex items-center gap-2 px-1 text-xs text-slate">
              {timeAgo(m.created_at)}
              {m.mine && m.read && " · Seen"}
              {!m.mine && !m.hidden && (
                <button type="button" onClick={() => setReporting(m)} className="inline-flex min-h-8 items-center gap-1 underline" aria-label="Report this message">
                  <Flag className="size-3" aria-hidden /> Report
                </button>
              )}
            </div>
          </li>
        ))}
        <div ref={end} />
      </ol>

      {reporting && (
        <div className="space-y-2 rounded-2xl bg-surface p-3 ring-1 ring-line" role="dialog" aria-label="Report message">
          <p className="font-semibold">What&apos;s wrong with this message?</p>
          {REPORT_REASONS.map(([value, label]) => (
            <button key={value} type="button" onClick={() => report(value)} className="block min-h-11 w-full rounded-xl px-3 text-left hover:bg-mist">{label}</button>
          ))}
          <Button variant="ghost" full onClick={() => setReporting(undefined)}>Cancel</Button>
        </div>
      )}

      {error && <Notice tone="warn">{error}</Notice>}
      {t.connected ? (
        <form onSubmit={send} className="sticky bottom-20 flex items-end gap-2 bg-mist/80 py-2 backdrop-blur md:bottom-0">
          <label className="flex-1">
            <span className="sr-only">Message</span>
            <textarea rows={1} maxLength={2000} required value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message"
              className="block max-h-40 min-h-12 w-full resize-y rounded-2xl border border-line bg-surface px-4 py-3 text-base focus:border-navy focus:outline-none focus:ring-0 focus-visible:outline-none" />
          </label>
          <Button type="submit" busy={busy} aria-label="Send"><Send className="size-4" aria-hidden /></Button>
        </form>
      ) : (
        <Notice>You&apos;re not connected any more, so you can&apos;t send messages.</Notice>
      )}
    </div>
  );
}
