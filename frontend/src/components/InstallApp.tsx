"use client";

import { Download, Share, X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { Button, Card } from "@/components/ui";

/** Chrome / Edge / Samsung Internet hand us this event when the app can be installed. */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// Registered as soon as this module loads (Providers imports it), because the event can fire before any screen mounts.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallPrompt; notify(); });
  window.addEventListener("appinstalled", () => { deferred = null; notify(); });
}

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

type Mode = "installed" | "prompt" | "ios" | "none";
function mode(): Mode {
  if (matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone) return "installed";
  if (deferred) return "prompt";
  // iPhone and iPad Safari have no install prompt: people add it from the Share menu.
  if (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  return "none";
}

const HIDE = "mb.install.hidden";

/** "Install the app" card. `dismissable` lets people hide it (home page); the profile copy always shows. */
export function InstallApp({ dismissable = false }: { dismissable?: boolean }) {
  const m = useSyncExternalStore(subscribe, mode, () => "none" as Mode);
  const hidden = useSyncExternalStore(subscribe, () => dismissable && localStorage.getItem(HIDE) === "1", () => true);
  const [steps, setSteps] = useState(false);

  if (hidden || m === "installed" || m === "none") return null;

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    notify();
  }

  return (
    <Card as="section" className="relative space-y-3">
      {dismissable && (
        <button type="button" aria-label="Hide app install" onClick={() => { localStorage.setItem(HIDE, "1"); notify(); }}
          className="absolute right-2 top-2 grid size-11 place-items-center rounded-full text-slate hover:bg-mist">
          <X className="size-4" aria-hidden />
        </button>
      )}
      <div className="flex items-center gap-3 pr-8">
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny static icon */}
        <img src="/icon-192.png" alt="" width={48} height={48} className="size-12 rounded-xl" />
        <div>
          <h2 className="font-display font-bold">Get the Mingle Bible app</h2>
          <p className="text-sm text-slate">Opens from your home screen, works offline and uses less data.</p>
        </div>
      </div>
      {m === "prompt" ? (
        <Button variant="navy" full onClick={install}><Download className="size-5" aria-hidden /> Install the app</Button>
      ) : steps ? (
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Open this page in <strong>Safari</strong>.</li>
          <li>Tap the <strong>Share</strong> button <Share className="inline size-4 align-text-bottom" aria-label="(square with an arrow)" />.</li>
          <li>Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
        </ol>
      ) : (
        <Button variant="navy" full onClick={() => setSteps(true)}><Download className="size-5" aria-hidden /> Install the app</Button>
      )}
    </Card>
  );
}
