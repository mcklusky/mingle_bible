"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { api } from "./api";

export type Badges = { notifications: number; messages: number; requests: number };
const ZERO: Badges = { notifications: 0, messages: 0, requests: 0 };

/** Unread counts for the top bar. Refreshes on navigation and every minute while the tab is visible. */
export function useBadges(enabled: boolean) {
  const path = usePathname();
  const [badges, setBadges] = useState<Badges>(ZERO);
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
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [path, enabled]);
  return badges;
}
