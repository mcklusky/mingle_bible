"use client";

import { AlertCircle, ChevronLeft, Loader2, RefreshCw, WifiOff } from "lucide-react";
import Link from "next/link";
import { useId } from "react";

import type { ApiError } from "@/lib/api";

/*
 * The shared kit (decisions 061, 062). Scale, used everywhere:
 *   radius   controls 12px (rounded-xl) · cards 16px (rounded-2xl) · pills full
 *   height   sm 36px · md 44px (default, touch target) · lg 48px (full-width form actions)
 *   type     page title 24/28 · section title 18 · card title 16 · body 15–16 · meta 14 · caption 12 (no smaller)
 *   colour   navy for ordinary actions; orange (`accent`) for the one key action on a screen
 */

type Variant = "primary" | "accent" | "secondary" | "navy" | "ghost" | "quiet" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-navy text-white shadow-sm hover:bg-navy-soft",
  accent: "bg-orange text-on-accent shadow-sm hover:brightness-[1.06] active:brightness-95",
  secondary: "bg-surface text-link ring-1 ring-line hover:bg-mist",
  navy: "bg-surface text-link ring-1 ring-line hover:bg-mist", // old name for "secondary"
  ghost: "bg-surface text-ink ring-1 ring-line hover:bg-mist",
  quiet: "text-slate hover:bg-mist hover:text-ink",
  danger: "bg-surface text-red-300 ring-1 ring-red-300/40 hover:bg-red-500/10",
};
const SIZES: Record<Size, string> = {
  sm: "min-h-9 gap-1.5 rounded-lg px-3 text-sm",
  md: "min-h-11 gap-2 rounded-xl px-4 text-[15px]",
  lg: "min-h-12 gap-2 rounded-xl px-5 text-base",
};
const BASE = "inline-flex items-center justify-center whitespace-nowrap font-semibold transition-[background-color,color,filter,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none";

const buttonClass = (variant: Variant, size: Size, full?: boolean) =>
  `${BASE} ${SIZES[size]} ${VARIANTS[variant]} ${full ? "w-full" : ""}`;

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; busy?: boolean; full?: boolean };

/** `full` buttons are form actions, so they default to the large size. */
export function Button({ variant = "primary", size, busy, full, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button {...rest} disabled={disabled || busy} aria-busy={busy || undefined}
      className={`${buttonClass(variant, size ?? (full ? "lg" : "md"), full)} ${className}`}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function LinkButton({ href, variant = "primary", size = "md", full, children, className = "" }: {
  href: string; variant?: Variant; size?: Size; full?: boolean; children: React.ReactNode; className?: string;
}) {
  return <Link href={href} className={`${buttonClass(variant, size, full)} ${className}`}>{children}</Link>;
}

export function Card({ children, className = "", as: Tag = "div" }: { children: React.ReactNode; className?: string; as?: "div" | "section" | "article" | "li" }) {
  return <Tag className={`surface-card rounded-2xl p-4 sm:p-5 ${className}`}>{children}</Tag>;
}

export function Field({ label, error, hint, children }: {
  label: string; error?: string; hint?: string; children: (id: string, describedBy?: string) => React.ReactNode;
}) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-ink">{label}</label>
      {children(id, describedBy)}
      {hint && !error && <p id={`${id}-hint`} className="text-sm text-slate">{hint}</p>}
      {error && <p id={`${id}-err`} role="alert" className="flex items-center gap-1.5 text-sm font-medium text-red-300"><AlertCircle className="size-4 shrink-0" aria-hidden />{error}</p>}
    </div>
  );
}

export const inputClass =
  "block w-full min-h-12 rounded-xl border border-line bg-surface px-4 text-base text-ink placeholder:text-slate/75 transition-colors hover:border-slate/40 focus:border-link focus:outline-none focus:ring-3 focus:ring-orange/25 disabled:bg-mist disabled:opacity-70 aria-[invalid=true]:border-red-300 aria-[invalid=true]:ring-red-300/20";

/** Page-level loading: skeleton rows in the shape of the cards that are coming. */
export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="space-y-3 py-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="surface-card flex items-center gap-4 rounded-2xl p-4" aria-hidden>
          <div className="size-12 shrink-0 rounded-xl bg-mist motion-safe:animate-pulse" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-2/3 rounded-full bg-mist motion-safe:animate-pulse" />
            <div className="h-3 w-1/3 rounded-full bg-mist/70 motion-safe:animate-pulse" />
          </div>
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const offline = error.status === 0;
  return (
    <Card className="flex flex-col items-center gap-2 py-10 text-center">
      <span className="mb-1 grid size-12 place-items-center rounded-full bg-mist text-slate" aria-hidden>
        {offline ? <WifiOff className="size-6" /> : <AlertCircle className="size-6" />}
      </span>
      <p className="font-display text-lg font-bold">{offline ? "You're offline" : "That didn't load"}</p>
      <p className="max-w-xs text-sm text-slate">{offline ? "Check your connection, then try again." : error.message}</p>
      {onRetry && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={onRetry}>
          <RefreshCw className="size-4" aria-hidden /> Try again
        </Button>
      )}
    </Card>
  );
}

export function EmptyState({ icon, title, body, action }: {
  icon: React.ReactNode; title: string; body?: string; action?: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center gap-2 py-10 text-center">
      <div className="mb-1 grid size-12 place-items-center rounded-2xl bg-orange/12 text-orange-deep [&_svg]:size-6" aria-hidden>{icon}</div>
      <p className="font-display text-lg font-bold">{title}</p>
      {body && <p className="max-w-xs text-sm text-slate">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </Card>
  );
}

export function Avatar({ name, photo, size = 40 }: { name: string; photo: string | null; size?: number }) {
  return (
    <span aria-hidden className="block shrink-0 overflow-hidden rounded-full ring-1 ring-line" style={{ width: size, height: size }}>
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element -- user uploads are already resized WebP
        <img src={photo} alt="" width={size} height={size} loading="lazy" onError={(event) => {
          event.currentTarget.classList.add("hidden");
          event.currentTarget.nextElementSibling?.classList.remove("hidden");
        }} className="size-full rounded-full object-cover" />
      )}
      <svg viewBox="0 0 64 64" width={size} height={size} role="presentation" className={photo ? "hidden" : ""}>
        <circle cx="32" cy="32" r="32" fill={avatarColor(name)} />
        <path d="M6 64c1-14 10-23 26-23s25 9 26 23H6Z" fill="#F2DDC8" />
        <circle cx="32" cy="23" r="12" fill="#F2DDC8" />
      </svg>
    </span>
  );
}

function avatarColor(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 2 === 0 ? "#4E8D5B" : "#D95B00";
}

export function Chip({ active, children, onClick }: { active?: boolean; children: React.ReactNode; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${active ? "bg-navy text-white" : "bg-surface text-slate ring-1 ring-line hover:bg-mist hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

/** Small status label. `spark` is for "now" and celebration only (decision 048). */
export function Badge({ tone = "neutral", children, className = "" }: { tone?: "neutral" | "info" | "success" | "warn" | "danger" | "spark"; children: React.ReactNode; className?: string }) {
  const style = {
    neutral: "bg-mist text-slate",
    info: "bg-mist text-link",
    success: "bg-emerald-500/10 text-emerald-300",
    warn: "bg-spark/10 text-spark-text",
    danger: "bg-red-500/10 text-red-300",
    spark: "bg-spark text-on-spark",
  }[tone];
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${style} ${className}`}>{children}</span>;
}

/** The one back link above detail pages. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="-ml-2 mb-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
      <ChevronLeft className="size-5" aria-hidden /> {children}
    </Link>
  );
}

export function PageTitle({ children, action, subtitle }: { children: React.ReactNode; action?: React.ReactNode; subtitle?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
      <div className="min-w-0">
        <h1 className="text-balance font-display text-2xl font-extrabold leading-tight tracking-tight text-ink sm:text-[1.75rem]">{children}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Section heading with an optional link or control on the right. */
export function SectionTitle({ id, children, action }: { id?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
      <h2 id={id} className="font-display text-lg font-bold">{children}</h2>
      {action}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: React.ReactNode }) {
  const style = tone === "warn" ? "bg-spark/10 text-ink ring-spark/35" : "bg-surface text-ink ring-line";
  return <div role="status" className={`rounded-xl px-4 py-3 text-sm leading-relaxed ring-1 ${style}`}>{children}</div>;
}

export function StaleNotice({ show }: { show: boolean }) {
  return show ? <Notice tone="warn">You&apos;re offline. Showing what you saw last.</Notice> : null;
}
