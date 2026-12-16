"use client";

import { useRouter } from "next/navigation";
import { ArrowRight, Mail, Phone, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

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
  // Sign-up and sign-in are the same phone + code flow; sign-up just asks for the email up front.
  const [signUp, setSignUp] = useState(false);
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

  async function googleSignIn(credential: string) {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<Tokens & { user: Me }>("/api/auth/google/", { body: { credential }, auth: false });
      signIn(r, r.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.orbit} aria-hidden="true" />
      <Bloom className={styles.bloom} />
      <div className={styles.column}>
        <section className={styles.card}>
          <div className="flex flex-col items-center text-center">
            <Logo onDark width={124} height={54} priority />
            <p className={styles.tagline}>{signUp ? "Welcome" : "Welcome back"}</p>
            <div className={styles.badge} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element -- tiny static icon */}
              <img src="/icon-192.png" alt="" width={64} height={64} className="size-16 rounded-full" />
              <span className={styles.badgeDot} />
            </div>
            <h1 className="mt-4 font-display text-[1.9rem] font-extrabold leading-tight tracking-[-0.03em]">{signUp ? "Create your account" : "Sign in"}</h1>
            <p className="mt-1 text-[15px] text-slate">{sentTo !== null ? "Enter the 6-digit code we sent you" : signUp ? "It takes a minute. No password needed." : "Enter your phone number to continue"}</p>
          </div>

        <div className="mt-7">
          {sentTo === null ? (
            <form onSubmit={requestCode} className="space-y-4" noValidate>
              <div role="tablist" aria-label="Sign in or create an account" className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-mist p-1">
                {[false, true].map((mode) => (
                  <button key={String(mode)} type="button" role="tab" aria-selected={signUp === mode}
                    onClick={() => { setSignUp(mode); setAskEmail(false); setError(undefined); setEmailError(undefined); }}
                    className={`min-h-11 rounded-xl text-sm font-bold ${signUp === mode ? "bg-orange text-on-accent shadow-sm" : "text-slate hover:text-ink"}`}>
                    {mode ? "Create account" : "Sign in"}
                  </button>
                ))}
              </div>
              <Field label="Phone number" error={error} hint="We'll send you a 6-digit code.">
                {(id, desc) => (
                  <IconInput icon={<Phone />}>
                  <input
                    id={id} aria-describedby={desc} aria-invalid={!!error}
                    className={`${inputClass} pl-11`} type="tel" inputMode="tel" autoComplete="tel"
                    placeholder="024 123 4567" value={phone} onChange={(e) => { setPhone(e.target.value); setAskEmail(false); if (!signUp) setEmail(""); }} required
                  />
                  </IconInput>
                )}
              </Field>
              {(signUp || askEmail) && (
                <Field label="Email" error={emailError} hint="We’ll send your sign-in code here.">
                  {(id, desc) => (
                    <IconInput icon={<Mail />}>
                    <input
                      id={id} aria-describedby={desc} aria-invalid={!!emailError}
                      className={`${inputClass} pl-11`} type="email" inputMode="email" autoComplete="email"
                      placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required
                    />
                    </IconInput>
                  )}
                </Field>
              )}
              <Button type="submit" variant="accent" full busy={busy} disabled={phone.replace(/\D/g, "").length < 9 || ((signUp || askEmail) && !email.includes("@"))}>{signUp ? "Create account" : "Send code"} <ArrowRight className="size-5" aria-hidden /></Button>
              {!signUp && <GoogleButton onCredential={googleSignIn} />}
              <p className="text-center text-sm text-slate">
                {signUp ? "Already have an account? " : "New to Mingle Bible? "}
                <button type="button" className="min-h-11 font-bold text-orange-deep underline-offset-4 hover:underline" onClick={() => { setSignUp(!signUp); setAskEmail(false); setError(undefined); setEmailError(undefined); }}>
                  {signUp ? "Sign in" : "Create an account"}
                </button>
              </p>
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
              <Button type="submit" variant="accent" full busy={busy} disabled={code.length !== 6}>Sign in <ArrowRight className="size-5" aria-hidden /></Button>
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
        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-slate">
          <ShieldCheck className="size-4 shrink-0" aria-hidden />
          <span>By signing in you agree to our <Link href="/terms" className="underline">Terms</Link> and <Link href="/privacy" className="underline">Privacy Policy</Link>.</span>
        </p>
        </section>
        <p className={styles.footnote}>Connect · Grow · Belong · For young single adults 18+ in Ghana</p>
      </div>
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

/** A form input with an icon inside its left edge (the input itself adds `pl-11`). */
function IconInput({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate [&_svg]:size-5" aria-hidden>{icon}</span>
      {children}
    </div>
  );
}

type GoogleId = { initialize(o: object): void; renderButton(el: HTMLElement, o: object): void };

/** "Continue with Google", shown only when the server has a Google client ID set. */
function GoogleButton({ onCredential }: { onCredential: (credential: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState("");
  const handler = useRef(onCredential);
  useEffect(() => { handler.current = onCredential; });

  useEffect(() => {
    api<{ google_client_id: string }>("/api/auth/providers/", { auth: false }).then((r) => setClientId(r.google_client_id)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!clientId) return;
    const draw = () => {
      const id = (window as unknown as { google?: { accounts: { id: GoogleId } } }).google?.accounts.id;
      if (!id || !box.current) return;
      id.initialize({ client_id: clientId, callback: (r: { credential: string }) => handler.current(r.credential) });
      id.renderButton(box.current, { theme: "filled_black", shape: "pill", size: "large", text: "continue_with", width: box.current.offsetWidth });
    };
    const src = "https://accounts.google.com/gsi/client";
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing) { draw(); existing.addEventListener("load", draw); return () => existing.removeEventListener("load", draw); }
    const script = Object.assign(document.createElement("script"), { src, async: true });
    script.addEventListener("load", draw);
    document.head.appendChild(script);
  }, [clientId]);

  if (!clientId) return null;
  return (
    <>
      <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-slate">
        <span className="h-px flex-1 bg-line" />or continue with<span className="h-px flex-1 bg-line" />
      </div>
      <div ref={box} className="flex min-h-11 justify-center" />
    </>
  );
}
