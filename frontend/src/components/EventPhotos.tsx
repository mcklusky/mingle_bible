"use client";

import { ChevronLeft, ChevronRight, Flag, ImagePlus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ReportForm } from "@/components/Feed";
import { Avatar, Card, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { shrinkImage } from "@/lib/shrinkImage";
import type { UUID } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Photo = {
  id: UUID; url: string; width: number | null; height: number | null; text: string; created_at: string;
  mine: boolean; can_delete: boolean; author: { id: UUID; display_name: string; photo: string | null };
};
type Album = { can_upload: boolean; photos: Photo[] };

const SHOWN = 6; // one big tile and five small fill a 3-column mosaic; the last says "+N" when there are more

/** The event's shared album: a mosaic on the page, a full-screen viewer on tap. */
export function EventPhotos({ eventId }: { eventId: UUID }) {
  const album = useLoad<Album>(`event-photos-${eventId}`, () => api(`/api/events/${eventId}/photos/`));
  const [open, setOpen] = useState<number | null>(null);
  const [progress, setProgress] = useState<string>();
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  if (!album.data || (!album.data.photos.length && !album.data.can_upload)) return null;
  const { photos, can_upload } = album.data;

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setError(undefined);
    const list = [...files];
    try {
      for (const [i, f] of list.entries()) {
        setProgress(list.length > 1 ? `Adding ${i + 1} of ${list.length}…` : "Adding your photo…");
        const form = new FormData();
        form.append("file", await shrinkImage(f, 1600));
        await api(`/api/events/${eventId}/photos/`, { form });
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "A photo didn't upload. Try again.");
    } finally {
      setProgress(undefined);
      if (input.current) input.current.value = "";
      album.reload();
    }
  }

  const extra = photos.length - SHOWN;
  return (
    <Card as="section" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold">Photos{photos.length ? <span className="ml-1.5 text-base font-semibold text-slate">{photos.length}</span> : null}</h2>
        {can_upload && (
          <label className={`flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-semibold ring-1 ring-link/35 ${progress ? "pointer-events-none opacity-60" : "bg-link/10 text-link hover:bg-link/15"}`}>
            <ImagePlus className="size-4" aria-hidden /> {progress ?? "Add photos"}
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={!!progress} onChange={(e) => add(e.target.files)} />
          </label>
        )}
      </div>
      {error && <Notice tone="warn">{error}</Notice>}
      {photos.length ? (
        <ul className="grid grid-cols-3 gap-1.5 overflow-hidden rounded-xl">
          {photos.slice(0, SHOWN).map((p, i) => (
            <li key={p.id} className={i === 0 ? "col-span-2 row-span-2" : ""}>
              <button type="button" onClick={() => setOpen(i)} className="group relative block aspect-square w-full overflow-hidden bg-mist"
                aria-label={i === SHOWN - 1 && extra > 0 ? `See all ${photos.length} photos` : `Photo by ${p.author.display_name}${p.text ? `: ${p.text}` : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- resized WebP from the API */}
                <img src={p.url} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />
                {i === SHOWN - 1 && extra > 0 && (
                  <span className="absolute inset-0 grid place-items-center bg-black/55 font-display text-2xl font-extrabold text-white">+{extra + 1}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" onClick={() => input.current?.click()}
          className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line px-4 py-8 text-slate hover:border-link/50 hover:text-ink">
          <ImagePlus className="size-8" aria-hidden />
          <span className="font-semibold">Add the first photo</span>
          <span className="text-sm">Everyone who can see this event will see the album.</span>
        </button>
      )}
      {open !== null && photos[open] && (
        <Viewer photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)}
          onDeleted={() => { setOpen(null); album.reload(); }} eventId={eventId} />
      )}
    </Card>
  );
}

function Viewer({ photos, index, onIndex, onClose, onDeleted, eventId }: {
  photos: Photo[]; index: number; onIndex: (i: number) => void; onClose: () => void; onDeleted: () => void; eventId: UUID;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const touchX = useRef<number | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const p = photos[index];
  const go = (d: number) => { setReporting(false); onIndex((index + d + photos.length) % photos.length); };
  // showModal focuses the first button (Delete); start on Close instead so Enter can never delete by accident.
  useEffect(() => { ref.current?.showModal(); closeBtn.current?.focus(); }, []);

  async function remove() {
    if (!confirm("Delete this photo for everyone?")) return;
    setBusy(true);
    try { await api(`/api/events/${eventId}/photos/${p.id}/`, { method: "DELETE" }); onDeleted(); } catch { setBusy(false); }
  }

  const iconBtn = "grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20";
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Event photos"
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 text-white backdrop:bg-black"
      onKeyDown={(e) => { if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); }}>
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-3 p-3">
          <Avatar name={p.author.display_name} photo={p.author.photo} size={36} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{p.author.display_name}</p>
            <p className="text-xs text-white/70">{index + 1} of {photos.length}</p>
          </div>
          {p.can_delete && <button type="button" className={iconBtn} aria-label="Delete photo" disabled={busy} onClick={remove}><Trash2 className="size-5" aria-hidden /></button>}
          {!p.mine && <button type="button" className={iconBtn} aria-label="Report photo" aria-expanded={reporting} onClick={() => setReporting((r) => !r)}><Flag className="size-5" aria-hidden /></button>}
          <button ref={closeBtn} type="button" className={iconBtn} aria-label="Close" onClick={() => ref.current?.close()}><X className="size-5" aria-hidden /></button>
        </header>
        <div className="relative min-h-0 flex-1"
          onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
          }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- resized WebP from the API */}
          <img key={p.id} src={p.url} alt={p.text || `Photo by ${p.author.display_name}`} className="size-full object-contain motion-safe:animate-[react-pop_200ms_ease-out]" />
          {photos.length > 1 && (
            <>
              <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className={`absolute left-3 top-1/2 hidden -translate-y-1/2 sm:grid ${iconBtn}`}><ChevronLeft className="size-6" aria-hidden /></button>
              <button type="button" onClick={() => go(1)} aria-label="Next photo" className={`absolute right-3 top-1/2 hidden -translate-y-1/2 sm:grid ${iconBtn}`}><ChevronRight className="size-6" aria-hidden /></button>
            </>
          )}
        </div>
        {(p.text || reporting) && (
          <footer className="mx-auto w-full max-w-lg p-3">
            {p.text && <p className="text-center text-sm text-white/90">{p.text}</p>}
            {reporting && <div className="rounded-2xl bg-surface p-1 text-ink"><ReportForm targetType="photo" targetId={p.id} onClose={() => setReporting(false)} /></div>}
          </footer>
        )}
      </div>
    </dialog>
  );
}
