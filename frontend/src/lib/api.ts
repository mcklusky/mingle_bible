/**
 * Talks to the Django API through the same-origin /api proxy.
 * Tokens live in localStorage so the app (and the QR page) keep working after a restart and offline.
 * shortcut: refresh token in localStorage is readable by XSS; move to an httpOnly cookie before wider rollout.
 */

const ACCESS = "mb.access";
const REFRESH = "mb.refresh";

export type Tokens = { access: string; refresh: string };

export class ApiError extends Error {
  constructor(
    public status: number,
    public data: unknown,
  ) {
    super(messageFrom(status, data));
  }

  /** Field errors from DRF: {field: ["msg"]}. */
  field(name: string): string | undefined {
    const v = (this.data as Record<string, unknown> | null)?.[name];
    return Array.isArray(v) ? String(v[0]) : typeof v === "string" ? v : undefined;
  }
}

function messageFrom(status: number, data: unknown): string {
  if (status === 0) return "You're offline. Check your connection and try again.";
  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    if (typeof d.detail === "string") return d.detail;
    const first = Object.values(d)[0];
    if (Array.isArray(first) && first.length) return String(first[0]);
  }
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return "That didn't work. Please try again.";
}

export const tokens = {
  get access() {
    return typeof window === "undefined" ? null : localStorage.getItem(ACCESS);
  },
  get refresh() {
    return typeof window === "undefined" ? null : localStorage.getItem(REFRESH);
  },
  set(t: Tokens) {
    localStorage.setItem(ACCESS, t.access);
    localStorage.setItem(REFRESH, t.refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS);
    localStorage.removeItem(REFRESH);
  },
};

let refreshing: Promise<boolean> | null = null;

/** One refresh at a time: parallel 401s wait for the same call (refresh tokens rotate, so a second call would fail). */
function refreshTokens(): Promise<boolean> {
  refreshing ??= (async () => {
    const refresh = tokens.refresh;
    if (!refresh) return false;
    const r = await fetch("/api/auth/refresh/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    }).catch(() => null);
    if (!r?.ok) {
      if (r && r.status === 401) tokens.clear(); // refresh expired or revoked: log out
      return false;
    }
    const data = await r.json();
    tokens.set({ access: data.access, refresh: data.refresh ?? refresh });
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

type Options = { method?: string; body?: unknown; form?: FormData; auth?: boolean };

export async function api<T = unknown>(path: string, opts: Options = {}, retried = false): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.auth !== false && tokens.access) headers.Authorization = `Bearer ${tokens.access}`;

  let r: Response;
  try {
    r = await fetch(path, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? "POST" : "GET"),
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
  } catch {
    throw new ApiError(0, null);
  }

  if (r.status === 401 && opts.auth !== false && !retried && (await refreshTokens())) {
    return api<T>(path, opts, true);
  }
  if (r.status === 204) return undefined as T;
  const json = r.headers.get("content-type")?.includes("json");
  const data = json ? await r.json() : r.ok ? await r.blob() : null; // blob: file downloads such as CSV exports
  if (!r.ok) throw new ApiError(r.status, data);
  return data as T;
}

/** Fetch a file with the user's token and hand it to the browser as a download. */
export async function download(path: string, filename: string) {
  const data = await api<unknown>(path);
  const blob = data instanceof Blob ? data : new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
