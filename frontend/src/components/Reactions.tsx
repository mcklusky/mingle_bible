"use client";

import { Heart, ThumbsUp } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import type { ReactionType } from "@/lib/types";

const YELLOW = "text-[#f7b928] light:text-[#8a5a00]";
/** Facebook's set, minus Angry, plus our Pray and Celebrate. Label colours pass AA in both themes. */
export const REACTIONS: { type: ReactionType; emoji: string; label: string; color: string }[] = [
  { type: "like", emoji: "👍", label: "Like", color: "text-fb" },
  { type: "love", emoji: "❤️", label: "Love", color: "text-[#ff5a6e] light:text-[#c81e3a]" },
  { type: "care", emoji: "🥰", label: "Care", color: YELLOW },
  { type: "haha", emoji: "😆", label: "Haha", color: YELLOW },
  { type: "wow", emoji: "😮", label: "Wow", color: YELLOW },
  { type: "sad", emoji: "😢", label: "Sad", color: YELLOW },
  { type: "pray", emoji: "🙏", label: "Pray", color: "text-spark-text" },
  { type: "celebrate", emoji: "🎉", label: "Celebrate", color: "text-spark-text" },
];
const BY_TYPE = Object.fromEntries(REACTIONS.map((r) => [r.type, r])) as Record<ReactionType, (typeof REACTIONS)[number]>;

/** Like and Love are filled colour badges (white icon in a circle); the rest are emoji faces. Sized by font-size. */
function Glyph({ type }: { type: ReactionType }) {
  if (type === "like" || type === "love") {
    const Icon = type === "like" ? ThumbsUp : Heart;
    return (
      <span aria-hidden className={`grid size-[1.12em] place-items-center rounded-full ${type === "like" ? "bg-navy" : "bg-orange-deep"}`}>
        <Icon className="size-[0.55em] fill-white stroke-white" strokeWidth={1.5} />
      </span>
    );
  }
  return <span aria-hidden>{BY_TYPE[type].emoji}</span>;
}

const OPEN_DELAY = 450; // hover (mouse) or press-and-hold (touch), like Facebook
const CLOSE_DELAY = 300;

/**
 * The Like button. Tap: like, or undo your reaction. Hover, press-and-hold, or Arrow Up: the emoji tray.
 */
export function ReactionButton({ mine, disabled, count = 0, compact = false, onReact }: { mine: ReactionType | null; disabled?: boolean; count?: number; compact?: boolean; onReact: (t: ReactionType) => void }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const hint = useId();

  const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  function pick(t: ReactionType) {
    clearTimeout(timer.current);
    setOpen(false);
    // Picking the reaction you already have keeps it (Facebook only removes it from the main button).
    if (t !== mine) onReact(t);
    button.current?.focus();
  }

  const current = mine ? BY_TYPE[mine] : null;
  return (
    <div ref={wrap} className={`relative ${compact ? "shrink-0" : "flex flex-1"}`}
      onPointerEnter={(e) => e.pointerType === "mouse" && !disabled && later(() => setOpen(true), OPEN_DELAY)}
      onPointerLeave={(e) => e.pointerType === "mouse" && later(() => setOpen(false), CLOSE_DELAY)}>
      {open && (
        <div role="toolbar" aria-label="Reactions"
          onKeyDown={(e) => {
            const items = [...e.currentTarget.querySelectorAll("button")];
            const i = items.indexOf(document.activeElement as HTMLButtonElement);
            if (e.key === "ArrowRight") items[(i + 1) % items.length]?.focus();
            else if (e.key === "ArrowLeft") items[(i - 1 + items.length) % items.length]?.focus();
            else if (e.key === "Escape") { setOpen(false); button.current?.focus(); }
            else return;
            e.preventDefault();
          }}
          className="absolute bottom-full left-0 z-20 mb-2 flex items-end rounded-full bg-surface p-1 shadow-[0_8px_24px_-8px_rgb(10_36_99_/_0.3)] ring-1 ring-line motion-safe:animate-[react-pop_160ms_ease-out]">
          {REACTIONS.map((r) => (
            <button key={r.type} type="button" onClick={() => pick(r.type)} aria-label={r.label} aria-pressed={mine === r.type}
              className="group/r relative grid size-9 origin-bottom place-items-center rounded-full text-[26px] leading-none transition-transform hover:-translate-y-1 hover:scale-125 focus-visible:-translate-y-1 focus-visible:scale-125 sm:size-11 sm:text-[30px] motion-reduce:transform-none">
              <Glyph type={r.type} />
              <span className="pointer-events-none absolute -top-7 hidden whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-canvas group-hover/r:block group-focus-visible/r:block" aria-hidden>{r.label}</span>
            </button>
          ))}
        </div>
      )}
      <button ref={button} type="button" disabled={disabled} aria-pressed={!!mine} aria-haspopup="true" aria-expanded={open} aria-describedby={hint}
        onPointerDown={(e) => { if (e.pointerType !== "mouse") { held.current = false; later(() => { held.current = true; setOpen(true); }, OPEN_DELAY); } }}
        onPointerUp={(e) => e.pointerType !== "mouse" && !held.current && clearTimeout(timer.current)}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (held.current) { held.current = false; return; } // the press-and-hold opened the tray instead
          clearTimeout(timer.current);
          setOpen(false);
          onReact(mine ?? "like");
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp") return;
          e.preventDefault();
          setOpen(true);
          requestAnimationFrame(() => wrap.current?.querySelector<HTMLButtonElement>('[role="toolbar"] button')?.focus());
        }}
        aria-label={count ? `${current?.label ?? "Like"}, ${count} reactions` : undefined}
        className={`flex min-h-10 ${compact ? "flex-none px-3" : "flex-1 px-2"} select-none items-center justify-center gap-1.5 rounded-lg text-sm font-semibold [-webkit-touch-callout:none] hover:bg-surface disabled:opacity-50 ${current ? current.color : "text-slate"}`}>
        {mine === "like" ? <span className="text-lg leading-none"><Glyph type="like" /></span>
          : current ? <span className="text-lg leading-none"><Glyph type={current.type} /></span>
          : <span className="text-lg leading-none"><Glyph type="like" /></span>}
        {count ? Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(count) : current ? current.label : "Like"}
      </button>
      <span id={hint} className="sr-only">Hold, or press Arrow Up, for more reactions.</span>
    </div>
  );
}

/** "😆❤️👍 You and 4 others", top three reactions as overlapping emoji, like Facebook. */
export function ReactionSummary({ counts, mine, compact = false }: { counts: Record<ReactionType, number>; mine: ReactionType | null; compact?: boolean }) {
  const total = REACTIONS.reduce((n, r) => n + (counts[r.type] ?? 0), 0);
  if (!total) return <span />;
  const top = REACTIONS.filter((r) => (counts[r.type] ?? 0) > 0).sort((a, b) => counts[b.type] - counts[a.type]).slice(0, 3);
  const others = total - 1;
  const text = mine ? (others ? `You and ${others} ${others === 1 ? "other" : "others"}` : "You") : String(total);
  return (
    <span className="flex items-center gap-1.5" title={top.map((r) => `${r.label} ${counts[r.type]}`).join(" · ")}>
      <span className="flex -space-x-1" aria-hidden>
        {top.map((r, i) => (
          <span key={r.type} style={{ zIndex: 3 - i }} className="relative grid size-[20px] place-items-center rounded-full bg-surface text-[18px] leading-none ring-2 ring-surface"><Glyph type={r.type} /></span>
        ))}
      </span>
      {!compact && <span>{text}</span>}
      <span className="sr-only">{text}; {top.map((r) => `${counts[r.type]} ${r.label}`).join(", ")}</span>
    </span>
  );
}
