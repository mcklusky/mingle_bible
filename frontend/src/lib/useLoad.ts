"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError } from "./api";

type Result<T> = { key: string | null; tick: number; data: T | null; error: ApiError | null; stale: boolean };

export const OFFLINE_PREFIX = "mb.cache:";

function readSaved<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(OFFLINE_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function save(key: string, data: unknown) {
  try {
    localStorage.setItem(OFFLINE_PREFIX + key, JSON.stringify(data));
  } catch {
    // storage full or blocked: the screen still works online
  }
}

/** Remove every saved offline copy (on sign-out, so the next person on this phone sees none of it). */
export function clearSaved() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(OFFLINE_PREFIX)).forEach((k) => localStorage.removeItem(k));
  } catch {}
}

/**
 * Load data for a screen with loading / error / reload states. `key` = null skips loading.
 * `offline`: keep the last answer on the device and show it (stale = true) when there is no connection.
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>, offline = false) {
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result<T>>({ key: null, tick: -1, data: null, error: null, stale: false });

  useEffect(() => {
    if (key === null) return;
    let live = true; // a late answer for an old key or tick is dropped
    load().then(
      (data) => {
        if (offline) save(key, data);
        if (live) setResult({ key, tick, data, error: null, stale: false });
      },
      (e) => {
        const error = e instanceof ApiError ? e : new ApiError(0, null);
        const saved = offline && error.status === 0 ? readSaved<T>(key) : null;
        if (!live) return;
        if (saved) setResult({ key, tick, data: saved, error: null, stale: true });
        else setResult((r) => ({ key, tick, data: r.data, error, stale: r.stale }));
      },
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the key or tick changes, not the closure
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  // Old data stays on screen while the next answer loads.
  const loading = key !== null && (result.key !== key || result.tick !== tick);
  return { data: result.data, error: loading ? null : result.error, loading, reload, stale: result.stale };
}
