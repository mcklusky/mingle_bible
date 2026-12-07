"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError } from "./api";

type Result<T> = { key: string | null; tick: number; data: T | null; error: ApiError | null };

/** Load data for a screen with loading / error / reload states. `key` = null skips loading. */
export function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result<T>>({ key: null, tick: -1, data: null, error: null });

  useEffect(() => {
    if (key === null) return;
    let live = true; // a late answer for an old key or tick is dropped
    load().then(
      (data) => live && setResult({ key, tick, data, error: null }),
      (e) => live && setResult((r) => ({ key, tick, data: r.data, error: e instanceof ApiError ? e : new ApiError(0, null) })),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the key or tick changes, not the closure
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  // Old data stays on screen while the next answer loads.
  const loading = key !== null && (result.key !== key || result.tick !== tick);
  return { data: result.data, error: loading ? null : result.error, loading, reload };
}
