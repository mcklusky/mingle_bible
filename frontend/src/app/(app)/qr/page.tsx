"use client";

import { RefreshCw, WifiOff } from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/Providers";
import { Logo } from "@/components/Logo";
import { Avatar, Button, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

const QR_CACHE = "mb.qr"; // payload kept on the device so the code shows in airplane mode (MVP acceptance criterion)

export default function QrPage() {
  const { me } = useAuth();
  const [payload, setPayload] = useState<string | null>(null);
  const [svg, setSvg] = useState<string>("");
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const show = useCallback(async (p: string) => {
    setPayload(p);
    localStorage.setItem(QR_CACHE, p);
    // Rendered on the device from the payload: no image download, works offline.
    setSvg(await QRCode.toString(p, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0A2463", light: "#FFFFFF" } }));
  }, []);

  useEffect(() => {
    const cached = localStorage.getItem(QR_CACHE);
    // localStorage only exists after hydration; showing the cached code first keeps the QR usable offline.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (cached) show(cached);
    api<{ payload: string }>("/api/me/qr/")
      .then((r) => { setOffline(false); return show(r.payload); })
      .catch((e: ApiError) => {
        if (e.status === 0) setOffline(true);
        else if (!cached) setError(e.message);
      });
  }, [show]);

  async function regenerate() {
    if (!confirm("Get a new QR code? Your old code will stop working straight away.")) return;
    setBusy(true);
    try {
      const r = await api<{ payload: string }>("/api/me/qr/", { method: "POST" });
      await show(r.payload);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't make a new code.");
    } finally {
      setBusy(false);
    }
  }

  if (!me) return null;

  return (
    <div className="mx-auto max-w-sm space-y-5 text-center">
      <h1 className="sr-only">My QR code</h1>
      {/* The lanyard badge: navy header with a punched slot, the code, and an orange wristband foot. */}
      <section className="surface-card overflow-hidden rounded-[22px]">
        <div className="relative bg-bar px-5 pb-12 pt-4 text-white">
          <span className="mx-auto block h-3 w-14 rounded-full bg-canvas" aria-hidden />
          <div className="mt-3 flex items-center justify-between text-left">
            <Logo onDark width={88} height={39} />
            <span className="rounded-full bg-white/12 px-2.5 py-1 text-xs font-semibold text-white">{me.membership_type === "member" ? "Member pass" : "Friend pass"}</span>
          </div>
        </div>
        <div className="relative -mt-9 flex flex-col items-center gap-3 px-5 pb-6">
          <span className="rounded-full ring-4 ring-surface"><Avatar name={me.display_name} photo={me.photo} size={68} /></span>
          <p className="font-display text-xl font-extrabold leading-tight">{me.display_name}</p>
          {svg ? (
            <div role="img" aria-label="Your personal QR code for event check-in" className="w-full max-w-64 rounded-2xl bg-white p-2 ring-1 ring-line [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          ) : error ? (
            <Notice tone="warn">{error}</Notice>
          ) : (
            <div className="aspect-square w-full max-w-64 rounded-2xl bg-mist motion-safe:animate-pulse" role="status"><span className="sr-only">Loading your code</span></div>
          )}
          <p className="font-semibold text-ink">Show this at the door to check in</p>
          {offline && payload && (
            <p className="flex items-center gap-2 text-sm text-slate"><WifiOff className="size-4" aria-hidden /> Offline: showing your saved code.</p>
          )}
        </div>
        <span className="block h-2 bg-orange" aria-hidden />
      </section>
      {payload && (
        <div className="space-y-1.5 border-t border-line pt-4">
          <Button variant="quiet" size="sm" busy={busy} onClick={regenerate} disabled={offline}>
            <RefreshCw className="size-4" aria-hidden /> Get a new code
          </Button>
          <p className="text-xs text-slate">Lost your phone or shared your code by mistake? Get a new code and the old one stops working.</p>
        </div>
      )}
    </div>
  );
}
