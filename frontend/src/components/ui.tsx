"use client";

import { AlertCircle, Loader2, RefreshCw, WifiOff } from "lucide-react";
import Link from "next/link";
import { useId } from "react";

import type { ApiError } from "@/lib/api";
import { initials } from "@/lib/format";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "navy" | "ghost" | "danger";
  busy?: boolean;
  full?: boolean;
};

const VARIANTS = {
  // Logo blue with white text (14.7:1); the faint tint ring keeps it visible on dark grey. "navy" is the quiet secondary.
  primary: "bg-navy text-white ring-1 ring-link/35 hover:bg-fb-fill hover:ring-fb-fill active:bg-navy",
  navy: "bg-link/10 text-link ring-1 ring-link/35 hover:bg-link/15 active:bg-link/10",
  ghost: "bg-mist/50 text-ink ring-1 ring-line hover:bg-mist",
  danger: "bg-red-500/10 text-red-300 ring-1 ring-red-400/40 hover:bg-red-500/20",
};
const BASE = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 font-semibold transition-colors active:translate-y-px";

export function Button({ variant = "primary", busy, full, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`${BASE} disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none ${VARIANTS[variant]} ${full ? "w-full" : ""} ${className}`}
    >
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function LinkButton({ href, variant = "primary", children, className = "" }: {
  href: string; variant?: keyof typeof VARIANTS; children: React.ReactNode; className?: string;
}) {
  return (
    <Link href={href} className={`${BASE} ${VARIANTS[variant]} ${className}`}>
      {children}
    </Link>
  );
}

export function Card({ children, className = "", as: Tag = "div" }: { children: React.ReactNode; className?: string; as?: "div" | "section" | "article" | "li" }) {
  return <Tag className={`surface-gloss rounded-[var(--radius-card)] p-4 ${className}`}>{children}</Tag>;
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
      {error && <p id={`${id}-err`} role="alert" className="text-sm font-medium text-red-300">{error}</p>}
    </div>
  );
}

export const inputClass =
  "block w-full min-h-12 rounded-xl border border-line bg-canvas/70 px-4 text-base text-ink placeholder:text-slate/60 transition-colors focus:border-orange focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:shadow-none disabled:opacity-60 aria-[invalid=true]:border-red-400";

/** Page-level loading: skeleton rows in the shape of the cards that are coming. */
export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="space-y-3 py-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-4 rounded-[var(--radius-card)] bg-surface p-4 ring-1 ring-white/5" aria-hidden>
          <div className="size-12 shrink-0 rounded-2xl bg-mist motion-safe:animate-pulse" />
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
  return (
    <Card className="flex flex-col items-center gap-3 py-8 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-orange/10 text-orange-deep" aria-hidden>
        {error.status === 0 ? <WifiOff className="size-7" /> : <AlertCircle className="size-7" />}
      </span>
      <p className="font-display text-lg font-bold">{error.status === 0 ? "You're offline" : "That didn't load"}</p>
      <p className="max-w-xs text-slate">{error.message}</p>
      {onRetry && (
        <Button variant="ghost" onClick={onRetry}>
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
      <div className="mb-2 grid size-16 place-items-center rounded-2xl bg-mist text-orange-deep ring-1 ring-line" aria-hidden>{icon}</div>
      <p className="font-display text-lg font-bold">{title}</p>
      {body && <p className="max-w-xs text-slate">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </Card>
  );
}

export function Avatar({ name, photo, size = 40 }: { name: string; photo: string | null; size?: number }) {
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- user uploads are already resized WebP
    <img src={photo} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-full object-cover ring-1 ring-white/10" style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-navy font-semibold text-white ring-1 ring-white/10" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {initials(name)}
    </span>
  );
}

export function Chip({ active, children, onClick }: { active?: boolean; children: React.ReactNode; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${active ? "bg-orange text-on-accent" : "bg-surface text-slate ring-1 ring-line hover:bg-mist hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

export function PageTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-tight text-ink">{children}</h1>
      {action}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: React.ReactNode }) {
  const style = tone === "warn" ? "bg-orange/10 text-orange-deep ring-orange/30" : "bg-navy/25 text-ink ring-navy-soft/40";
  return <div role="status" className={`rounded-2xl p-4 text-sm ring-1 ${style}`}>{children}</div>;
}

export function StaleNotice({ show }: { show: boolean }) {
  return show ? <Notice tone="warn">You&apos;re offline. Showing what you saw last.</Notice> : null;
}
