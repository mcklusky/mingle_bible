"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";

import { readTheme, saveTheme, type ThemePref } from "@/lib/theme";

const OPTIONS: { value: ThemePref; label: string; Icon: typeof Sun }[] = [
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "light", label: "Light", Icon: Sun },
  { value: "system", label: "Match my phone", Icon: Monitor },
];

/** Appearance switch, saved on this device only. */
export function ThemePicker() {
  const [pref, setPref] = useState<ThemePref>(() => (typeof window === "undefined" ? "dark" : readTheme()));
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-semibold text-ink">Appearance</legend>
      <div className="grid grid-cols-3 gap-2">
        {OPTIONS.map(({ value, label, Icon }) => (
          <label key={value} className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl px-2 text-center text-sm font-semibold ring-1 transition has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-orange ${pref === value ? "bg-orange text-on-accent ring-orange gloss-accent" : "bg-mist/50 text-slate ring-line hover:text-ink"}`}>
            <input type="radio" name="theme" value={value} checked={pref === value} className="sr-only"
              onChange={() => { setPref(value); saveTheme(value); }} />
            <Icon className="size-4 shrink-0" aria-hidden /> {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One-tap switch for the top bar and sidebar: flips between dark and light. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const [light, setLight] = useState(() => typeof document !== "undefined" && document.documentElement.dataset.theme === "light");
  const flip = () => { saveTheme(light ? "dark" : "light"); setLight(!light); };
  return (
    <button type="button" onClick={flip} aria-label={light ? "Switch to dark mode" : "Switch to light mode"}
      className={`grid size-11 place-items-center rounded-full text-ink hover:bg-mist ${className}`}>
      {light ? <Moon className="size-6" aria-hidden /> : <Sun className="size-6" aria-hidden />}
    </button>
  );
}
