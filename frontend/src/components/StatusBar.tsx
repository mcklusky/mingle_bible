"use client";

import { Flag, ImagePlus, MessageCircle, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { CommentsDrawer } from "@/components/CommentsDrawer";
import { ReportForm } from "@/components/Feed";
import { useAuth } from "@/components/Providers";
import { Avatar, Button, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { shrinkImage } from "@/lib/shrinkImage";
import type { StatusGroup, StatusItem } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const BACKGROUNDS = ["#0a2463", "#ff6a00", "#1f7a5c", "#6b3fa0", "#b04a00", "#16348a"];
const SEEN_KEY = "mb.status.seen";
const SECONDS = 5;

function readSeenSnapshot(): string {
  try { return localStorage.getItem(SEEN_KEY) || "[]"; } catch { return "[]"; }
}
function parseSeenSnapshot(snapshot: string): Set<string> {
  try {
    const value: unknown = JSON.parse(snapshot);
    return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);
  } catch { return new Set(); }
}
function subscribeToSeen(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("mb-status-seen", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("mb-status-seen", callback);
  };
}
function markSeen(id: string) {
  let ids: Set<string>;
  try { ids = new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); } catch { ids = new Set(); }
  ids.add(id);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...ids].slice(-300)));
    window.dispatchEvent(new Event("mb-status-seen"));
  } catch {}
}
const ago = (iso: string) => {
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  return h < 1 ? "Just now" : `${h}h ago`;
};

/** Home: round status circles (me first). Statuses disappear after 24 hours. */
export function StatusBar() {
  const { me } = useAuth();
  const list = useLoad<StatusGroup[]>("statuses", () => api("/api/statuses/"));
  const [viewing, setViewing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const seenSnapshot = useSyncExternalStore(subscribeToSeen, readSeenSnapshot, () => "[]");
  const seen = parseSeenSnapshot(seenSnapshot);
  if (!me) return null;
  const groups = list.data ?? [];
  const canPost = me.status === "active" || me.status === "limited";
  const mineIndex = groups.findIndex((g) => g.author.id === me.id);
  const myUnseen = mineIndex >= 0 && groups[mineIndex].items.some((item) => !seen.has(item.id));
  if (!canPost && groups.length === 0) return null;

  return (
    <section aria-label="Status">
      <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {canPost && (
          <li className="shrink-0">
            <div className="relative w-[68px]">
              <button type="button" onClick={() => (mineIndex >= 0 ? setViewing(mineIndex) : setAdding(true))}
                className={`block rounded-full p-[3px] ${myUnseen ? "bg-orange" : "bg-line"}`}
                aria-label="My status">
                <span className="block rounded-full bg-canvas p-[2px]"><Avatar name={me.display_name || me.first_name} photo={me.photo} size={56} /></span>
              </button>
              <button type="button" onClick={() => setAdding(true)} aria-label="Add to your status"
                className="absolute bottom-4 right-0 grid size-6 place-items-center rounded-full border-2 border-canvas bg-orange text-on-accent">
                <Plus className="size-3.5" strokeWidth={3} aria-hidden />
              </button>
              <p className="mt-1 truncate text-center text-xs font-semibold text-ink">My status</p>
            </div>
          </li>
        )}
        {groups.map((g, i) => {
          if (g.author.id === me.id) return null;
          const unseen = g.items.some((it) => !seen.has(it.id));
          return (
            <li key={g.author.id} className="w-[68px] shrink-0">
              <button type="button" onClick={() => setViewing(i)} aria-label={`View ${g.author.display_name}'s status${unseen ? " (new)" : ""}`}
                className={`block rounded-full p-[3px] ${unseen ? "bg-orange" : "bg-line"}`}>
                <span className="block rounded-full bg-canvas p-[2px]"><Avatar name={g.author.display_name} photo={g.author.photo} size={56} /></span>
              </button>
              <p className="mt-1 truncate text-center text-xs text-slate">{g.author.display_name.split(" ")[0]}</p>
            </li>
          );
        })}
      </ul>
      {viewing !== null && groups[viewing] && (
        <Viewer groups={groups} start={viewing} myId={me.id}
          onClose={() => setViewing(null)} onChanged={list.reload} />
      )}
      {adding && <AddStatus onClose={() => setAdding(false)} onPosted={() => { setAdding(false); list.reload(); }} />}
    </section>
  );
}

function Viewer({ groups, start, myId, onClose, onChanged }: {
  groups: StatusGroup[]; start: number; myId: string; onClose: () => void; onChanged: () => void;
}) {
  const [g, setG] = useState(start);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const group = groups[g];
  const item: StatusItem | undefined = group?.items[i];
  const mine = group?.author.id === myId;
  const closeBtn = useRef<HTMLButtonElement>(null);

  function next() {
    if (i + 1 < group.items.length) setI(i + 1);
    else if (g + 1 < groups.length) { setG(g + 1); setI(0); }
    else onClose();
  }
  function prev() {
    if (i > 0) setI(i - 1);
    else if (g > 0) { setG(g - 1); setI(0); }
  }

  useEffect(() => { closeBtn.current?.focus(); }, []);
  useEffect(() => { if (item) markSeen(item.id); }, [item]);
  useEffect(() => {
    if (paused || !item) return;
    const t = setTimeout(next, SECONDS * 1000);
    return () => clearTimeout(t);
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (commenting) return; // typing in the comments box
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (!item) return null;

  async function remove() {
    if (!confirm("Delete this status?")) return;
    await api(`/api/statuses/${item!.id}/`, { method: "DELETE" });
    onChanged();
    onClose();
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={`${group.author.display_name}'s status`} className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="relative mx-auto flex w-full max-w-md flex-1 flex-col">
        <div className="flex gap-1 px-3 pt-3" aria-hidden>
          {group.items.map((it, n) => (
            <span key={it.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
              {n === i ? <Fill key={it.id} paused={paused} /> : <span className={`block h-full bg-white ${n < i ? "w-full" : "w-0"}`} />}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-3 px-3 py-3">
          <Avatar name={group.author.display_name} photo={group.author.photo} size={36} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{mine ? "My status" : group.author.display_name}</p>
            <p className="text-xs text-white/70">{ago(item.created_at)}{item.status === "pending_review" ? " · waiting for a leader to check" : ""}</p>
          </div>
          {mine ? (
            <button type="button" onClick={remove} aria-label="Delete this status" className="grid size-11 place-items-center rounded-full hover:bg-white/10"><Trash2 className="size-5" aria-hidden /></button>
          ) : (
            <button type="button" onClick={() => { setPaused(true); setReporting(true); }} aria-label="Report this status" className="grid size-11 place-items-center rounded-full hover:bg-white/10"><Flag className="size-5" aria-hidden /></button>
          )}
          <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-full hover:bg-white/10"><X className="size-6" aria-hidden /></button>
        </div>

        <div className="relative mx-3 mb-3 flex flex-1 items-center justify-center overflow-hidden rounded-2xl" style={{ background: item.image ? "#000" : item.background }}
          onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(reporting || commenting)}>
          {item.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- uploads are resized WebP
            <img src={item.image} alt={item.text || `Photo from ${group.author.display_name}`} className="max-h-full max-w-full object-contain" />
          ) : null}
          {item.text && (
            <p className={item.image
              ? "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-5 pb-6 pt-12 text-center text-base"
              : "px-8 text-center font-display text-2xl font-bold leading-snug"}>{item.text}</p>
          )}
          <button type="button" onClick={prev} aria-label="Previous" className="absolute inset-y-0 left-0 w-1/3" />
          <button type="button" onClick={next} aria-label="Next" className="absolute inset-y-0 right-0 w-2/3" />
        </div>
        {item.status === "visible" && (
          <button type="button" onClick={() => { setPaused(true); setCommenting(true); }}
            className="mx-3 mb-3 flex min-h-12 items-center justify-center gap-2 rounded-full bg-white/12 text-sm font-semibold hover:bg-white/20">
            <MessageCircle className="size-5" aria-hidden />
            {(() => {
              const n = counts[item.id] ?? item.comment_count ?? 0;
              return n > 0 ? `${n} comment${n === 1 ? "" : "s"}` : mine ? "Comments" : "Reply";
            })()}
          </button>
        )}
        {commenting && (
          <CommentsDrawer base={`/api/statuses/${item.id}/comments/`} item="statuses" reportTarget="status_cmt" labelId={`status-comments-${item.id}`}
            onClose={() => { setCommenting(false); setPaused(false); }} onCount={(n) => setCounts((c) => ({ ...c, [item.id]: n }))} />
        )}
        {reporting && (
          <div className="mx-3 mb-3 rounded-2xl bg-surface p-1 text-ink">
            <ReportForm targetType="status" targetId={item.id} onClose={() => { setReporting(false); setPaused(false); }} />
          </div>
        )}
      </div>
    </div>
  );
}

function AddStatus({ onClose, onPosted }: { onClose: () => void; onPosted: () => void }) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>();
  const [background, setBackground] = useState(BACKGROUNDS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function pick(f: File | null) {
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : undefined);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const form = new FormData();
      form.append("text", text);
      form.append("background", background);
      if (file) form.append("upload_image", await shrinkImage(file, 1280));
      await api<StatusItem>("/api/statuses/", { form });
      onPosted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't post your status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="add-status" className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="w-full max-w-md space-y-4 rounded-t-3xl bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 id="add-status" className="font-display text-lg font-bold">New status</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-full hover:bg-mist"><X className="size-5" aria-hidden /></button>
        </div>
        <div className="relative grid aspect-[4/5] max-h-[45dvh] w-full place-items-center overflow-hidden rounded-2xl" style={{ background: preview ? "#000" : background }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
          {preview && <img src={preview} alt="" className="max-h-full max-w-full object-contain" />}
          <label htmlFor="status-text" className="sr-only">Status text</label>
          <textarea id="status-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} rows={3}
            placeholder={preview ? "Add a caption…" : "Type a status…"}
            className={`${preview ? "absolute inset-x-3 bottom-3 rounded-xl bg-black/55 px-3 py-2 text-base" : "w-full bg-transparent px-6 text-center font-display text-2xl font-bold"} resize-none text-white placeholder:text-white/70 focus:outline-none`} />
        </div>
        <div className="flex items-center gap-2">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files?.[0] ?? null)} />
          <Button type="button" variant="secondary" size="sm" className="min-h-11" onClick={() => input.current?.click()}>
            <ImagePlus className="size-5" aria-hidden /> {file ? "Change photo" : "Photo"}
          </Button>
          {file ? (
            <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => pick(null)}>Remove photo</Button>
          ) : (
            <div className="flex gap-1.5" role="radiogroup" aria-label="Background colour">
              {BACKGROUNDS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={background === c} aria-label={`Colour ${c}`} onClick={() => setBackground(c)}
                  className={`size-8 rounded-full ring-offset-2 ${background === c ? "ring-2 ring-ink" : ""}`} style={{ background: c }} />
              ))}
            </div>
          )}
        </div>
        {error && <Notice tone="warn">{error}</Notice>}
        <Button type="submit" variant="accent" full busy={busy} disabled={!text.trim() && !file}>Share status</Button>
        <p className="text-center text-xs text-slate">Your gathering place and your connections can see it for 24 hours.</p>
      </form>
    </div>
  );
}

/** The current story's bar, filled with the Web Animations API so it can pause (and respects reduced motion). */
function Fill({ paused }: { paused: boolean }) {
  const el = useRef<HTMLSpanElement>(null);
  const anim = useRef<Animation | null>(null);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    anim.current = el.current?.animate([{ width: "0%" }, { width: "100%" }], { duration: reduce ? 0 : SECONDS * 1000, fill: "forwards" }) ?? null;
    return () => anim.current?.cancel();
  }, []);
  useEffect(() => { if (paused) anim.current?.pause(); else anim.current?.play(); }, [paused]);
  return <span ref={el} className="block h-full w-0 bg-white" />;
}
