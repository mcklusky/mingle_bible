"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef } from "react";

export const lightboxButton = "grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20";

/** Full-screen photo viewer: swipe, arrow keys and Esc. Opens with focus on Close, never on a destructive action. */
export function Lightbox({ label, images, index, onIndex, onClose, header, actions, footer }: {
  label: string;
  images: { key: string; src: string; alt: string }[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  header?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const touchX = useRef<number | null>(null);
  const img = images[index];
  const many = images.length > 1;
  const go = (d: number) => onIndex((index + d + images.length) % images.length);
  useEffect(() => { ref.current?.showModal(); closeBtn.current?.focus(); }, []);

  return (
    <dialog ref={ref} onClose={onClose} aria-label={label}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 text-white backdrop:bg-black"
      onKeyDown={(e) => { if (!many) return; if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); }}>
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-3 p-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">{header}</div>
          {many && <p className="shrink-0 text-sm text-white/70">{index + 1} of {images.length}</p>}
          {actions}
          <button ref={closeBtn} type="button" className={lightboxButton} aria-label="Close" onClick={() => ref.current?.close()}><X className="size-5" aria-hidden /></button>
        </header>
        <div className="relative min-h-0 flex-1"
          onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (many && Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
          }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- resized WebP from the API */}
          <img key={img.key} src={img.src} alt={img.alt} className="absolute inset-0 size-full object-contain motion-safe:animate-[react-pop_200ms_ease-out]" />
          {many && (
            <>
              <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className={`absolute left-3 top-1/2 hidden -translate-y-1/2 sm:grid ${lightboxButton}`}><ChevronLeft className="size-6" aria-hidden /></button>
              <button type="button" onClick={() => go(1)} aria-label="Next photo" className={`absolute right-3 top-1/2 hidden -translate-y-1/2 sm:grid ${lightboxButton}`}><ChevronRight className="size-6" aria-hidden /></button>
            </>
          )}
        </div>
        {footer && <footer className="mx-auto w-full max-w-lg p-3">{footer}</footer>}
      </div>
    </dialog>
  );
}
