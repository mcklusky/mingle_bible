"use client";

import { BellRing } from "lucide-react";
import { useEffect, useState } from "react";

import { Button, Card } from "@/components/ui";
import { api } from "@/lib/api";

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Offers phone notifications when the browser supports push and the server has a VAPID key. */
export function PushToggle() {
  const [state, setState] = useState<"unsupported" | "off" | "on" | "blocked">("unsupported");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    navigator.serviceWorker.getRegistration()
      .then((reg) => (Notification.permission === "denied" ? "blocked" : reg?.pushManager.getSubscription().then((sub) => (sub ? "on" : "off"))))
      .then((s) => setState(s ?? "off"));
  }, []);

  if (state === "unsupported" || state === "on") return null;

  async function enable() {
    setBusy(true);
    try {
      const { public_key } = await api<{ public_key: string | null }>("/api/notifications/push/");
      if (!public_key) return setState("unsupported");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(public_key) });
      await api("/api/notifications/push/", { body: sub.toJSON() });
      setState("on");
    } catch {
      setState(Notification.permission === "denied" ? "blocked" : "off");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex items-center gap-3">
      <BellRing className="size-6 shrink-0 text-orange-deep" aria-hidden />
      <p className="flex-1 text-sm text-slate">
        {state === "blocked" ? "Notifications are blocked in your browser settings." : "Turn on phone notifications so calls ring, and to get event reminders and announcements."}
      </p>
      {state === "off" && <Button busy={busy} onClick={enable}>Turn on</Button>}
    </Card>
  );
}
