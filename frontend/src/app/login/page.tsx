"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Logo } from "@/components/Logo";
import { useAuth } from "@/components/Providers";
import { Button, Field, inputClass } from "@/components/ui";
import { api, ApiError, type Tokens } from "@/lib/api";
import type { Me } from "@/lib/types";

export default function LoginPage() {
  const { me, ready, signIn } = useAuth();
  const router = useRouter();
  const [phone, setPhone] = useState("");
  // Pilot: codes go by email until SMS is live. The API asks for an email only when it needs one.
  const [email, setEmail] = useState("");
  const [askEmail, setAskEmail] = useState(false);
  const [emailError, setEmailError] = useState<string>();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sentLabel, setSentLabel] = useState("");
  const [debugCode, setDebugCode] = useState<string>();
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (ready && me) router.replace(me.onboarded ? "/" : "/onboarding");
  }, [me, ready, router]);

  useEffect(() => {
    if (!resendIn) return;
    const timer = setTimeout(() => setResendIn((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setEmailError(undefined);
    try {
      const r = await api<{ phone: string; sent_to: string; debug_code?: string }>("/api/auth/otp/request/", { body: { phone, email }, auth: false });
      setSentTo(r.phone);
      setSentLabel(r.sent_to);
      setDebugCode(r.debug_code);
      setCode(r.debug_code ?? "");
      setResendIn(30);
    } catch (err) {
      const emailMsg = err instanceof ApiError ? err.field("email") : undefined;
      if (emailMsg) {
        setAskEmail(true);
        // First ask is a prompt, not a mistake.
        setEmailError(email ? emailMsg : undefined);
      } else {
        setError(err instanceof ApiError ? (err.field("phone") ?? err.message) : String(err));
      }
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ phone: string; sent_to: string; debug_code?: string }>("/api/auth/otp/request/", { body: { phone, email }, auth: false });
      setSentTo(r.phone);
      setSentLabel(r.sent_to);
      setDebugCode(r.debug_code);
      setCode(r.debug_code ?? "");
      setResendIn(30);
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("phone") ?? err.field("email") ?? err.message) : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<Tokens & { user: Me }>("/api/auth/otp/verify/", { body: { phone: sentTo, code }, auth: false });
      signIn(r, r.user);
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("code") ?? err.message) : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden px-6 pb-10 pt-[max(3rem,env(safe-area-inset-top))] text-ink">
      <div className="pointer-events-none absolute -left-40 top-20 z-0 size-96 rounded-full bg-navy/25 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -right-40 bottom-0 z-0 size-96 rounded-full bg-orange/10 blur-3xl" aria-hidden />
      <div className="relative z-10 mx-auto w-full max-w-sm flex-1">
        <Logo width={200} height={88} priority className="mx-auto" />
        <p className="mt-4 text-center font-display text-xl font-bold">Connect. Grow. Belong.</p>
        <p className="mt-2 text-center text-slate">Akwaaba! Sign in with your phone number. No password needed.</p>

        <div className="surface-gloss mt-10 rounded-[var(--radius-card)] p-5 text-ink shadow-card sm:p-6">
          {sentTo === null ? (
            <form onSubmit={requestCode} className="space-y-4" noValidate>
              <Field label="Phone number" error={error} hint="We'll send you a 6-digit code.">
                {(id, desc) => (
                  <input
                    id={id} aria-describedby={desc} aria-invalid={!!error}
                    className={inputClass} type="tel" inputMode="tel" autoComplete="tel"
                    placeholder="024 123 4567" value={phone} onChange={(e) => { setPhone(e.target.value); setAskEmail(false); setEmail(""); }} required
                  />
                )}
              </Field>
              {askEmail && (
                <Field label="Email" error={emailError} hint="New here? For now we email your code. You'll use the same email next time.">
                  {(id, desc) => (
                    <input
                      id={id} aria-describedby={desc} aria-invalid={!!emailError}
                      className={inputClass} type="email" inputMode="email" autoComplete="email"
                      placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required
                    />
                  )}
                </Field>
              )}
              <Button type="submit" full busy={busy} disabled={phone.replace(/\D/g, "").length < 9 || (askEmail && !email.includes("@"))}>Send code</Button>
            </form>
          ) : (
            <form onSubmit={verify} className="space-y-4" noValidate>
              <Field label={`Code sent to ${sentLabel}`} error={error}>
                {(id, desc) => (
                  <input
                    id={id} aria-describedby={desc} aria-invalid={!!error}
                    className={`${inputClass} text-center text-2xl tracking-[0.5em]`}
                    inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}"
                    value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoFocus required
                  />
                )}
              </Field>
              {debugCode && <p className="rounded-lg bg-orange/20 px-3 py-2 text-center text-sm font-semibold" role="status">Local test code: {debugCode}</p>}
              <Button type="submit" full busy={busy} disabled={code.length !== 6}>Sign in</Button>
              <div className="text-center text-sm" aria-live="polite">
                {resendIn > 0 ? <p className="text-slate">You can request another code in {resendIn}s.</p> : (
                  <button type="button" className="min-h-11 font-semibold text-ink underline" onClick={resendCode} disabled={busy}>Resend code</button>
                )}
              </div>
              <button type="button" className="min-h-11 w-full text-sm font-semibold text-orange-deep" onClick={() => { setSentTo(null); setCode(""); setError(undefined); }}>
                Use a different number
              </button>
            </form>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-white/70">For young single adults aged 18 and over.</p>
      </div>
    </main>
  );
}
