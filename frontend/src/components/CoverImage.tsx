"use client";

import { Image as ImageIcon } from "lucide-react";
import { useState } from "react";

/** Shared cover slot for classes and events, with the same fallback for missing or broken images. */
export function CoverImage({ src, label, className = "" }: {
  src?: string | null; label: string; className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = !!src && failedSrc === src;

  return (
    <div className={`relative aspect-[2.4/1] w-full overflow-hidden ${className}`}>
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- uploaded cover images are resized WebP
        <img src={src} alt="" loading="lazy" onError={() => setFailedSrc(src)} className="absolute inset-0 size-full object-cover" />
      ) : (
        <div role="img" aria-label={label} className="absolute inset-0 grid place-content-center justify-items-center gap-2 bg-gradient-to-br from-mist via-surface to-orange/10 text-slate">
          <span className="grid size-12 place-items-center rounded-2xl bg-white/80 text-orange-deep shadow-sm ring-1 ring-line">
            <ImageIcon className="size-6" aria-hidden />
          </span>
          <span className="text-sm font-semibold">{label}</span>
        </div>
      )}
    </div>
  );
}
