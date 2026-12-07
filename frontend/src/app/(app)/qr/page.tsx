"use client";

import { RefreshCw, WifiOff } from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/Providers";
import { Avatar, Button, Card, Notice, Spinner } from "@/components/ui";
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
    <div className="space-y-4 text-center">
      <h1 className="font-display text-2xl font-extrabold">My QR code</h1>
      <Card className="flex flex-col items-center gap-4 py-6">
        <div className="flex items-center gap-3">
          <Avatar name={me.display_name} photo={me.photo} size={48} />
          <p className="font-display text-lg font-bold">{me.display_name}</p>
        </div>
        {svg ? (
          <div role="img" aria-label="Your personal QR code for event check-in" className="w-full max-w-72 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        ) : error ? (
          <Notice tone="warn">{error}</Notice>
        ) : (
          <Spinner label="Loading your code" />
        )}
        <p className="text-slate">Show this at the door to check in.</p>
        {offline && payload && (
          <p className="flex items-center gap-2 text-sm text-slate"><WifiOff className="size-4" aria-hidden /> Offline: showing your saved code.</p>
        )}
      </Card>
      {payload && (
        <Button variant="ghost" busy={busy} onClick={regenerate} disabled={offline}>
          <RefreshCw className="size-4" aria-hidden /> Get a new code
        </Button>
      )}
      <p className="text-xs text-slate">Lost your phone or shared your code by mistake? Get a new code and the old one stops working.</p>
    </div>
  );
}
