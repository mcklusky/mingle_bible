"use client";

import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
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
  // Orange primary actions carry navy text: white on #FF6A00 fails contrast.
  primary: "bg-orange text-navy hover:brightness-105",
  navy: "bg-navy text-white hover:bg-navy-soft",
  ghost: "bg-white text-navy ring-1 ring-line hover:bg-mist",
  danger: "bg-white text-red-700 ring-1 ring-red-200 hover:bg-red-50",
};

export function Button({ variant = "primary", busy, full, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-semibold transition disabled:opacity-60 ${VARIANTS[variant]} ${full ? "w-full" : ""} ${className}`}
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
    <Link href={href} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-semibold ${VARIANTS[variant]} ${className}`}>
      {children}
    </Link>
  );
}

export function Card({ children, className = "", as: Tag = "div" }: { children: React.ReactNode; className?: string; as?: "div" | "section" | "article" | "li" }) {
  return <Tag className={`rounded-[var(--radius-card)] bg-white p-4 shadow-[0_1px_2px_rgba(10,36,99,0.06)] ${className}`}>{children}</Tag>;
}

export function Field({ label, error, hint, children }: {
  label: string; error?: string; hint?: string; children: (id: string, describedBy?: string) => React.ReactNode;
}) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-navy">{label}</label>
      {children(id, describedBy)}
      {hint && !error && <p id={`${id}-hint`} className="text-sm text-slate">{hint}</p>}
      {error && <p id={`${id}-err`} role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}

export const inputClass =
  "block w-full min-h-12 rounded-xl border border-line bg-white px-4 text-base text-navy placeholder:text-slate/60 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/20 aria-[invalid=true]:border-red-600";

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex justify-center py-10 text-slate">
      <Loader2 className="size-6 animate-spin" aria-hidden />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  return (
    <Card className="flex flex-col items-center gap-3 py-8 text-center">
      <AlertCircle className="size-8 text-orange-deep" aria-hidden />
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
      <div className="mb-1 text-orange-deep" aria-hidden>{icon}</div>
      <p className="font-display text-lg font-bold">{title}</p>
      {body && <p className="max-w-xs text-slate">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </Card>
  );
}

export function Avatar({ name, photo, size = 40 }: { name: string; photo: string | null; size?: number }) {
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- user uploads are already resized WebP
    <img src={photo} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-navy font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.38 }}>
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
      className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition ${active ? "bg-navy text-white" : "bg-white text-navy ring-1 ring-line"}`}
    >
      {children}
    </button>
  );
}

export function PageTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h1 className="font-display text-2xl font-extrabold text-navy">{children}</h1>
      {action}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: React.ReactNode }) {
  const style = tone === "warn" ? "bg-orange/10 text-orange-deep ring-orange/30" : "bg-navy/5 text-navy ring-navy/10";
  return <div role="status" className={`rounded-2xl p-4 text-sm ring-1 ${style}`}>{children}</div>;
}

export function StaleNotice({ show }: { show: boolean }) {
  return show ? <Notice tone="warn">You&apos;re offline. Showing what you saw last.</Notice> : null;
}
