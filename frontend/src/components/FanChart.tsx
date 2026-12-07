"use client";

/** A 5-generation fan chart. Ancestors use Ahnentafel numbers: 2 father, 3 mother, 2n father of n, 2n+1 mother of n.
 * Generation k (1–4) holds positions 2^k … 2^(k+1)−1, spread over the top half-circle with the father's side on the left. */

export type Ancestor = { position: number; name: string; birth_year: number | null; death_year: number | null; place: string; temple_done: boolean };

const RINGS = [[0, 64], [64, 138], [138, 204], [204, 262], [262, 312]] as const; // [inner, outer] radius per generation 0–4
const SIZE = [0, 17, 14, 12, 11]; // label font size per generation

export function relation(position: number): string {
  const steps = position.toString(2).slice(1).split("").map((b) => (b === "0" ? "father" : "mother"));
  const s = steps.join("'s ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function years(a: Pick<Ancestor, "birth_year" | "death_year">) {
  if (!a.birth_year && !a.death_year) return "";
  return `${a.birth_year ?? "?"}–${a.death_year ?? ""}`;
}

const pt = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;

function wedge(r0: number, r1: number, a0: number, a1: number) {
  return `M${pt(r0, a0)} L${pt(r1, a0)} A${r1} ${r1} 0 0 1 ${pt(r1, a1)} L${pt(r0, a1)} A${r0} ${r0} 0 0 0 ${pt(r0, a0)} Z`;
}

function shorten(s: string, max: number) {
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

export function FanChart({ me, people, onPick }: { me: string; people: Ancestor[]; onPick: (position: number) => void }) {
  const byPos = new Map(people.map((p) => [p.position, p]));
  const slots: React.ReactNode[] = [];
  for (let k = 1; k <= 4; k++) {
    const n = 2 ** k;
    const [r0, r1] = RINGS[k];
    const rm = (r0 + r1) / 2;
    for (let i = 0; i < n; i++) {
      const position = n + i;
      const a0 = Math.PI + (i * Math.PI) / n;
      const a1 = Math.PI + ((i + 1) * Math.PI) / n;
      const mid = (a0 + a1) / 2;
      const deg = (mid * 180) / Math.PI;
      const p = byPos.get(position);
      // Inner two rings read along the arc; the narrow outer rings read outwards from the centre.
      const radial = k >= 3;
      const rot = radial ? (deg < 270 ? deg + 180 : deg) : deg + 90;
      const name = p ? (k >= 3 ? p.name.split(" ")[0] : p.name) : "";
      const label = p ? `${relation(position)}: ${p.name}${years(p) ? `, ${years(p)}` : ""}${p.temple_done ? ", temple work done" : ""}` : `Add your ${relation(position).toLowerCase()}`;
      const tone = p?.temple_done ? "fill-spark/25 group-hover/w:fill-spark/40" : p ? "fill-link/20 group-hover/w:fill-link/35" : "fill-mist group-hover/w:fill-link/15";
      slots.push(
        <g key={position} role="button" tabIndex={0} aria-label={label} className="group/w cursor-pointer outline-none"
          onClick={() => onPick(position)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(position); } }}>
          <title>{label}</title>
          <path d={wedge(r0, r1, a0, a1)} className={`${tone} stroke-canvas transition-colors group-focus-visible/w:stroke-orange`} strokeWidth={2.5} />
          <g transform={`translate(${pt(rm, mid).replace(" ", ",")})${p || k === 1 ? ` rotate(${rot.toFixed(1)})` : ""}`} className="pointer-events-none">
            {p ? (
              <>
                <text textAnchor="middle" dy={k <= 2 ? "-0.15em" : "0.35em"} fontSize={SIZE[k]} className="fill-ink font-semibold">{shorten(name, [0, 16, 14, 9, 7][k])}</text>
                {k <= 2 && years(p) && <text textAnchor="middle" dy="1.15em" fontSize={SIZE[k] - 3} className="fill-slate">{years(p)}</text>}
              </>
            ) : (
              <text textAnchor="middle" dy="0.35em" fontSize={k === 1 ? 13 : SIZE[k] + 2} className="fill-slate">{k === 1 ? `+ ${position === 2 ? "Father" : "Mother"}` : "+"}</text>
            )}
          </g>
        </g>,
      );
    }
  }
  return (
    <svg viewBox="-318 -318 636 326" className="w-full select-none" role="group" aria-label="Your family tree, five generations">
      <g className="[transform-box:view-box] [transform-origin:50%_97.5%] motion-safe:animate-[fan-in_700ms_cubic-bezier(.2,.8,.2,1)]">
        {slots}
        <path d={wedge(0.01, RINGS[0][1], Math.PI, 2 * Math.PI)} className="fill-navy" />
        <text textAnchor="middle" y={-22} fontSize={15} className="fill-white font-display font-bold">{shorten(me, 10)}</text>
      </g>
    </svg>
  );
}
