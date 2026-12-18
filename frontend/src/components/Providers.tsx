"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

import "@/components/InstallApp"; // starts listening for the install prompt early
import { api, ApiError, tokens, type Tokens } from "@/lib/api";
import { applyTheme, readTheme, saveTheme } from "@/lib/theme";
import type { Me } from "@/lib/types";
import { clearSaved } from "@/lib/useLoad";

const ME_CACHE = "mb.me"; // last known profile, so the app shell and QR page render offline

type Auth = {
  me: Me | null;
  ready: boolean;
  signIn: (t: Tokens, me: Me) => void;
  signOut: () => void;
  setMe: (me: Me) => void;
  reloadMe: () => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside Providers");
  return ctx;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [me, setMeState] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  const setMe = useCallback((m: Me) => {
    setMeState(m);
    localStorage.setItem(ME_CACHE, JSON.stringify(m));
    // The account's appearance follows the member to every device.
    if (m.theme && m.theme !== readTheme()) saveTheme(m.theme);
    for (const [k, v] of Object.entries(m.sounds ?? {})) localStorage.setItem(`mb.${k}`, v);
  }, []);

  const signOut = useCallback(() => {
    void fetch("/api/auth/logout/", { method: "POST", credentials: "same-origin" }).catch(() => {});
    tokens.clear();
    localStorage.removeItem(ME_CACHE);
    localStorage.removeItem("mb.qr");
    clearSaved();
    setMeState(null);
  }, []);

  const reloadMe = useCallback(async () => {
    try {
      setMe(await api<Me>("/api/me/"));
    } catch (e) {
      // Offline: keep the cached profile. Logged out on the server: clear it.
      if (e instanceof ApiError && e.status === 401) signOut();
    }
  }, [setMe, signOut]);

  // "Match my phone": follow the system setting live.
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: light)");
    const follow = () => { if (readTheme() === "system") applyTheme("system"); };
    mq.addEventListener("change", follow);
    return () => mq.removeEventListener("change", follow);
  }, []);

  useEffect(() => {
    const cached = localStorage.getItem(ME_CACHE);
    // localStorage only exists after hydration, so the cached profile is read here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (cached) setMeState(JSON.parse(cached));
    // If access has expired, /me returns 401 and api() silently refreshes from the cookie.
    // With no connection it fails offline and leaves the cached shell and QR available.
    reloadMe().finally(() => setReady(true));

    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
  }, [reloadMe]);

  const signIn = useCallback(
    (t: Tokens, m: Me) => {
      tokens.set(t);
      setMe(m);
    },
    [setMe],
  );

  return (
    <AuthContext.Provider value={{ me, ready, signIn, signOut, setMe, reloadMe }}>{children}</AuthContext.Provider>
  );
}
