"use client";

import { useState } from "react";

import { Lightbox } from "@/components/Lightbox";
import { Avatar } from "@/components/ui";

type Img = { url: string; width: number; height: number };

// Facebook-style layouts: 3 and 4 photos put the first one large on the left with the rest stacked beside it.
const GRID: Record<number, { box: string; first: string }> = {
  2: { box: "grid-cols-2 grid-rows-1 aspect-[2/1]", first: "" },
  3: { box: "grid-cols-3 grid-rows-2 aspect-[4/3]", first: "col-span-2 row-span-2" },
  4: { box: "grid-cols-3 grid-rows-3 aspect-[4/3]", first: "col-span-2 row-span-3" },
};

/** A post's photos laid out as a collage; tap one to see them full screen. */
export function PhotoCollage({ images, author }: { images: Img[]; author: { display_name: string; photo: string | null } }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!images.length) return null;
  const shown = images.slice(0, 4);
  const one = shown.length === 1;
  // A single photo keeps its shape, within sensible limits (tall portrait to wide landscape).
  const ratio = one && shown[0].width && shown[0].height ? Math.min(1.91, Math.max(0.8, shown[0].width / shown[0].height)) : 1;
  const layout = GRID[shown.length];

  return (
    <>
      <div className={`mt-3 grid gap-0.5 overflow-hidden rounded-xl bg-line ${one ? "grid-rows-1" : layout.box}`} style={one ? { aspectRatio: ratio } : undefined}>
        {shown.map((img, i) => (
          <button key={img.url} type="button" onClick={() => setOpen(i)}
            className={`group relative min-h-0 overflow-hidden bg-mist ${i === 0 && !one ? layout.first : ""}`}
            aria-label={`Open photo ${i + 1} of ${images.length}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- already resized WebP from the API */}
            <img src={img.url} alt="" width={img.width} height={img.height} loading="lazy" decoding="async"
              className="size-full object-cover transition-[filter] duration-200 group-hover:brightness-95" />
          </button>
        ))}
      </div>
      {open !== null && (
        <Lightbox label="Post photos" index={open} onIndex={setOpen} onClose={() => setOpen(null)}
          images={images.map((img, i) => ({ key: img.url, src: img.url, alt: `Photo ${i + 1} from ${author.display_name}` }))}
          header={<>
            <Avatar name={author.display_name} photo={author.photo} size={36} />
            <p className="truncate text-sm font-semibold">{author.display_name}</p>
          </>} />
      )}
    </>
  );
}
