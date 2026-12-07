"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { api } from "./api";

export type Badges = { notifications: number; messages: number; requests: number };
/** Dispatch on window to refresh the counts now, e.g. after a chat was read. */
export const REFRESH = "mb:badges";
const ZERO: Badges = { notifications: 0, messages: 0, requests: 0 };

/** Unread counts for the top bar. Refreshes on navigation and every minute while the tab is visible. */
export function useBadges(enabled: boolean) {
  const path = usePathname();
  const [badges, setBadges] = useState<Badges | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      api<Badges>("/api/badges/").then((b) => alive && setBadges(b), () => {});
    };
    load();
    const timer = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    window.addEventListener(REFRESH, load);
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", load); window.removeEventListener(REFRESH, load); };
  }, [path, enabled]);
  return { ...(badges ?? ZERO), loaded: badges !== null };
}
