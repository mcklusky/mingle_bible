"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Logo } from "@/components/Logo";
import { useAuth } from "@/components/Providers";
import { Button, Field, inputClass } from "@/components/ui";
import { api, ApiError, type Tokens } from "@/lib/api";
import type { Me } from "@/lib/types";
import styles from "./login.module.css";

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
        if (emailMsg.startsWith("This account has no email saved.")) {
          // An address entered here can't help: existing accounts only receive codes at their saved email.
          setAskEmail(false);
          setError(emailMsg);
        } else {
          setAskEmail(true);
          // First ask is a prompt, not a mistake.
          setEmailError(email ? emailMsg : undefined);
        }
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
    <main className={styles.page}>
      <section className={styles.brandPanel}>
        <div className={styles.brandGlow} aria-hidden="true" />
        <Bloom className={styles.bloom} />
        <Logo onDark width={150} height={66} priority className={`relative z-10 lg:!w-[180px] ${styles.logo}`} />
        <div className={styles.brandCopy}>
          <p className={styles.brandHeadline}>Connect.<br />Grow.<br />Belong.</p>
          <p className={styles.brandDescription}>Find your people, plan what comes next, and stay close to your community.</p>
        </div>
        <p className="relative mt-8 hidden text-sm font-semibold text-white/70 lg:block">Young Single Adults · Ghana</p>
      </section>

      <section className={styles.formPanel}>
        <div className={styles.glassCard}>
          <div className={styles.cardShine} aria-hidden="true" />
          <div className={styles.formContent}>
          <div className="mx-auto w-full max-w-sm">
            <h1 className="font-display text-[1.8rem] font-extrabold leading-tight tracking-[-0.03em]">Welcome back</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-slate">Sign in to Mingle Bible with your phone number. No password needed.</p>

        <div className="mt-7">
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
                <Field label="Email" error={emailError} hint="New here? Enter the email where you’d like to receive your sign-in code.">
                  {(id, desc) => (
                    <input
                      id={id} aria-describedby={desc} aria-invalid={!!emailError}
                      className={inputClass} type="email" inputMode="email" autoComplete="email"
                      placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required
                    />
                  )}
                </Field>
              )}
              <Button type="submit" variant="accent" full busy={busy} disabled={phone.replace(/\D/g, "").length < 9 || (askEmail && !email.includes("@"))}>Send code</Button>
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
              {debugCode && <p className="rounded-xl bg-orange/12 px-3 py-2 text-center text-sm font-semibold text-ink" role="status">Test code: {debugCode}</p>}
              <Button type="submit" variant="accent" full busy={busy} disabled={code.length !== 6}>Sign in</Button>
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
        <p className="mt-8 text-sm text-slate">For young single adults aged 18 and over.</p>
          </div>
          </div>
        </div>
      </section>
    </main>
  );
}

/** The organic orange bloom from the brand mood (four rounded petals), drawn once in SVG. */
function Bloom({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" aria-hidden className={className} fill="currentColor">
      <path d="M100 100C78 70 58 24 86 10c22-11 34 30 14 90Z" />
      <path d="M100 100c30-22 76-42 90-14 11 22-30 34-90 14Z" />
      <path d="M100 100c22 30 42 76 14 90-22 11-34-30-14-90Z" />
      <path d="M100 100c-30 22-76 42-90 14-11-22 30-34 90-14Z" />
    </svg>
  );
}
