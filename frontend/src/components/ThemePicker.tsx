"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";

import { useAuth } from "@/components/Providers";
import { api } from "@/lib/api";
import { readTheme, saveTheme, type ThemePref } from "@/lib/theme";
import type { Me } from "@/lib/types";

const OPTIONS: { value: ThemePref; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "Auto", Icon: Monitor },
];

/** Appearance switch: applies on this device at once and is saved to the account for the others. */
export function ThemePicker() {
  const { setMe } = useAuth();
  const [pref, setPref] = useState<ThemePref>(() => (typeof window === "undefined" ? "light" : readTheme()));
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-semibold text-ink">Appearance</legend>
      <div className="grid grid-cols-3 gap-2">
        {OPTIONS.map(({ value, label, Icon }) => (
          <label key={value} className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl px-2 text-center text-sm font-semibold ring-1 transition has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-orange ${pref === value ? "bg-navy text-white ring-navy" : "bg-surface text-slate ring-line hover:bg-mist hover:text-ink"}`}>
            <input type="radio" name="theme" value={value} checked={pref === value} className="sr-only"
              onChange={() => {
                setPref(value); saveTheme(value);
                api<Me>("/api/me/", { method: "PATCH", body: { theme: value } }).then(setMe, () => {});
              }} />
            <Icon className="size-4 shrink-0" aria-hidden /> {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
