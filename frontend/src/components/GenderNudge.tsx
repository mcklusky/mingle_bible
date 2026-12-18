"use client";

import { X } from "lucide-react";
import { useState } from "react";

import { useAuth } from "@/components/Providers";
import { Card } from "@/components/ui";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";

const HIDE = "mb.gendernudge.until";
const AGAIN_DAYS = 14;

/** Home card for members who haven't said their gender: one tap saves it. "Not now" asks again in two weeks. */
export function GenderNudge() {
  const { me, setMe } = useAuth();
  const [hidden, setHidden] = useState(() => typeof window === "undefined" || Number(localStorage.getItem(HIDE) ?? 0) > Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!me || me.gender || hidden) return null;

  async function choose(gender: "female" | "male") {
    setBusy(true);
    setError("");
    try {
      setMe(await api<Me>("/api/me/", { method: "PATCH", body: { gender } }));
    } catch {
      setError("Couldn't save. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const later = () => { localStorage.setItem(HIDE, String(Date.now() + AGAIN_DAYS * 864e5)); setHidden(true); };

  return (
    <Card as="section" className="relative space-y-3">
      <button type="button" aria-label="Not now" onClick={later} className="absolute right-2 top-2 grid size-11 place-items-center rounded-full text-slate hover:bg-mist">
        <X className="size-4" aria-hidden />
      </button>
      <div className="pr-8">
        <h2 className="font-display font-bold">Get the right reminders</h2>
        <p className="mt-1 text-sm text-slate">Tell us your gender so we can remind you about events like the Relief Society devotional. Only you can see this.</p>
      </div>
      <div className="flex gap-2">
        {(["female", "male"] as const).map((g) => (
          <button key={g} type="button" disabled={busy} onClick={() => choose(g)}
            className="min-h-11 flex-1 rounded-full bg-navy text-sm font-semibold capitalize text-white hover:bg-navy/90 disabled:opacity-60">
            {g}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </Card>
  );
}
