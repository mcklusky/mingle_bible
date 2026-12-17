"use client";

import { Flag, Heart, ImagePlus, MessageCircle, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import { CommentsDrawer } from "@/components/CommentsDrawer";
import { ReportForm } from "@/components/Feed";
import { Lightbox, lightboxButton } from "@/components/Lightbox";
import { Avatar, Card, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { shrinkImage } from "@/lib/shrinkImage";
import type { UUID } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Photo = {
  id: UUID; url: string; width: number | null; height: number | null; text: string; created_at: string;
  mine: boolean; can_delete: boolean; comment_count?: number; like_count?: number; liked?: boolean; author: { id: UUID; display_name: string; photo: string | null };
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
  const [reporting, setReporting] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [likes, setLikes] = useState<Record<string, { liked: boolean; n: number }>>({}); // optimistic overrides
  const [busy, setBusy] = useState(false);
  const p = photos[index];

  const like = likes[p.id] ?? { liked: !!p.liked, n: p.like_count ?? 0 };
  async function toggleLike() {
    const next = { liked: !like.liked, n: like.n + (like.liked ? -1 : 1) };
    setLikes((l) => ({ ...l, [p.id]: next }));
    try { await api(`/api/events/photos/${p.id}/like/`, { method: next.liked ? "PUT" : "DELETE" }); }
    catch { setLikes((l) => ({ ...l, [p.id]: like })); }
  }

  async function remove() {
    if (!confirm("Delete this photo for everyone?")) return;
    setBusy(true);
    try { await api(`/api/events/${eventId}/photos/${p.id}/`, { method: "DELETE" }); onDeleted(); } catch { setBusy(false); }
  }

  return (
    <Lightbox label="Event photos" index={index} onClose={onClose} onIndex={(i) => { setReporting(false); setCommenting(false); onIndex(i); }}
      images={photos.map((x) => ({ key: x.id, src: x.url, alt: x.text || `Photo by ${x.author.display_name}` }))}
      header={<>
        <Avatar name={p.author.display_name} photo={p.author.photo} size={36} />
        <p className="truncate text-sm font-semibold">{p.author.display_name}</p>
      </>}
      actions={<>
        {p.can_delete && <button type="button" className={lightboxButton} aria-label="Delete photo" disabled={busy} onClick={remove}><Trash2 className="size-5" aria-hidden /></button>}
        {!p.mine && <button type="button" className={lightboxButton} aria-label="Report photo" aria-expanded={reporting} onClick={() => setReporting((r) => !r)}><Flag className="size-5" aria-hidden /></button>}
      </>}
      footer={<>
        {p.text && <p className="text-center text-sm text-white/90">{p.text}</p>}
        <div className="mt-2 flex gap-2">
        <button type="button" onClick={toggleLike} aria-pressed={like.liked} aria-label={`${like.liked ? "Unlike" : "Like"} photo (${like.n})`}
          className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-white/12 px-5 text-sm font-semibold tabular-nums hover:bg-white/20">
          <Heart className={`size-5 ${like.liked ? "fill-orange text-orange" : ""}`} aria-hidden />{like.n || ""}
        </button>
        <button type="button" onClick={() => setCommenting(true)}
          className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-white/12 text-sm font-semibold hover:bg-white/20">
          <MessageCircle className="size-5" aria-hidden />
          {(() => { const n = counts[p.id] ?? p.comment_count ?? 0; return n ? `${n} comment${n === 1 ? "" : "s"}` : "Comment"; })()}
        </button>
        </div>
        {commenting && (
          <CommentsDrawer base={`/api/events/photos/${p.id}/comments/`} item="events/photos" reportTarget="photo_cmt" labelId={`photo-comments-${p.id}`}
            onClose={() => setCommenting(false)} onCount={(n) => setCounts((c) => ({ ...c, [p.id]: n }))} />
        )}
        {reporting && <div className="rounded-2xl bg-surface p-1 text-ink"><ReportForm targetType="photo" targetId={p.id} onClose={() => setReporting(false)} /></div>}
      </>} />
  );
}
