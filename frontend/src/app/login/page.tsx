"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/Providers";
import { Button, Field, inputClass } from "@/components/ui";
import { api, ApiError, type Tokens } from "@/lib/api";
import type { Me } from "@/lib/types";

export default function LoginPage() {
  const { me, ready, signIn } = useAuth();
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (ready && me) router.replace(me.onboarded ? "/" : "/onboarding");
  }, [me, ready, router]);

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ phone: string }>("/api/auth/otp/request/", { body: { phone }, auth: false });
      setSentTo(r.phone);
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("phone") ?? err.message) : String(err));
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
    <main className="flex min-h-dvh flex-col bg-navy px-6 pb-10 pt-[max(3rem,env(safe-area-inset-top))] text-white">
      <div className="mx-auto w-full max-w-sm flex-1">
        <Image src="/logo-white.webp" alt="Mingle Bible" width={200} height={88} priority className="mx-auto" />
        <p className="mt-4 text-center font-display text-xl font-bold">Connect. Grow. Belong.</p>
        <p className="mt-2 text-center text-white/80">Akwaaba! Sign in with your phone number. No password needed.</p>

        <div className="mt-10 rounded-[var(--radius-card)] bg-white p-5 text-navy">
          {sentTo === null ? (
            <form onSubmit={requestCode} className="space-y-4" noValidate>
              <Field label="Phone number" error={error} hint="We'll text you a 6-digit code.">
                {(id, desc) => (
                  <input
                    id={id} aria-describedby={desc} aria-invalid={!!error}
                    className={inputClass} type="tel" inputMode="tel" autoComplete="tel"
                    placeholder="024 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} required
                  />
                )}
              </Field>
              <Button type="submit" full busy={busy} disabled={phone.replace(/\D/g, "").length < 9}>Send code</Button>
            </form>
          ) : (
            <form onSubmit={verify} className="space-y-4" noValidate>
              <Field label={`Code sent to ${sentTo}`} error={error}>
                {(id, desc) => (
                  <input
                    id={id} aria-describedby={desc} aria-invalid={!!error}
                    className={`${inputClass} text-center text-2xl tracking-[0.5em]`}
                    inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}"
                    value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoFocus required
                  />
                )}
              </Field>
              <Button type="submit" full busy={busy} disabled={code.length !== 6}>Sign in</Button>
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
