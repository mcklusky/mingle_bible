"use client";

import { CameraOff, ChevronLeft, Search } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { Avatar, Button, Card, Field, inputClass, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { makeQrReader } from "@/lib/qrReader";
import type { CheckInMember, CheckInResult, RegistrationStatus } from "@/lib/types";

// 04-User-Flows: green = in, amber = already in, red = can't check in.
const TONE: Record<CheckInResult["result"], { bg: string; title: string }> = {
  checked_in: { bg: "bg-green-700 text-white", title: "Checked in" },
  already_checked_in: { bg: "bg-amber-300 text-ink", title: "Already checked in" },
  not_registered: { bg: "bg-red-700 text-white", title: "Not registered" },
  registration_not_confirmed: { bg: "bg-red-700 text-white", title: "Registration not confirmed" },
  member_not_eligible: { bg: "bg-red-700 text-white", title: "Can't check in" },
  event_not_available: { bg: "bg-red-700 text-white", title: "Can't attend this event" },
  event_full: { bg: "bg-red-700 text-white", title: "Event is full" },
  walk_in_unavailable: { bg: "bg-red-700 text-white", title: "Registration needed" },
  event_not_open: { bg: "bg-red-700 text-white", title: "Check-in isn't open" },
  invalid_qr: { bg: "bg-red-700 text-white", title: "Not a Mingle Bible code" },
};
const RESUME_AFTER_MS = 2500;

type SearchHit = { registration_id: string; status: RegistrationStatus; member: CheckInMember; checked_in_at: string | null };

export default function ScanPage() {
  const { id } = useParams<{ id: string }>();
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<"starting" | "on" | "denied" | "none">("starting");
  const [result, setResult] = useState<CheckInResult>();
  const [count, setCount] = useState(0);
  const busy = useRef(false);
  const last = useRef({ code: "", at: 0 });
  const walkInModeRef = useRef(false);
  const [walkInMode, setWalkInMode] = useState(false);

  const show = useCallback((r: CheckInResult) => {
    setResult(r);
    if (r.result === "checked_in") { setCount((c) => c + 1); navigator.vibrate?.(80); }
    else navigator.vibrate?.([60, 60, 60]);
  }, []);

  const submit = useCallback(async (path: string, body: object): Promise<CheckInResult | undefined> => {
    try {
      const response = await api<CheckInResult>(`/api/events/${id}/${path}/`, { body });
      show(response);
      return response;
    } catch (e) {
      const data = e instanceof ApiError ? (e.data as CheckInResult | null) : null;
      if (data?.result) show(data);
      else setResult({ result: "event_not_open", detail: e instanceof ApiError ? e.message : "That didn't work." });
      return data?.result ? data : undefined;
    }
  }, [id, show]);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setCamera("none");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      } catch {
        return setCamera("denied");
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      video.current!.srcObject = stream;
      await video.current!.play().catch(() => {});
      setCamera("on");
      const read = await makeQrReader();
      const tick = async () => {
        if (stopped) return;
        if (!busy.current && video.current) {
          const code = await read(video.current).catch(() => null);
          const now = Date.now();
          // The same code stays in view for a while: only send it again after the result has been seen.
          if (code && !(code === last.current.code && now - last.current.at < RESUME_AFTER_MS * 2)) {
            last.current = { code, at: now };
            busy.current = true;
            await submit(walkInModeRef.current ? "walk-in" : "check-in", { payload: code });
            setTimeout(() => { busy.current = false; setResult(undefined); }, RESUME_AFTER_MS);
          }
        }
        timer = setTimeout(tick, 200);
      };
      tick();
    })();
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [submit]);

  // Manual check-in for people without their phone.
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>();
  const [searchError, setSearchError] = useState<string>();
  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearchError(undefined);
    try {
      setHits(await api<SearchHit[]>(`/api/events/${id}/check-in/search/?q=${encodeURIComponent(q.trim())}`));
    } catch (err) {
      setSearchError(err instanceof ApiError ? err.message : "Search failed.");
    }
  }
  async function manual(hit: SearchHit) {
    const response = await submit("check-in/manual", { registration_id: hit.registration_id });
    if (response && ["checked_in", "already_checked_in"].includes(response.result)) {
      setHits((h) => h?.map((x) => x.registration_id === hit.registration_id
        ? { ...x, checked_in_at: response.checked_in_at ?? x.checked_in_at }
        : x));
    }
  }

  const tone = result && TONE[result.result];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link href={`/leader/events/${id}`} className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
          <ChevronLeft className="size-5" aria-hidden /> Event
        </Link>
        <p className="text-sm font-semibold text-ink" aria-live="polite">{count} checked in on this phone</p>
      </div>

      <div className="relative aspect-square overflow-hidden rounded-[var(--radius-card)] bg-navy">
        <video ref={video} muted playsInline className="size-full object-cover" aria-label="Camera view for scanning QR codes" />
        {camera === "on" && !result && <div className="pointer-events-none absolute inset-[18%] rounded-3xl border-4 border-orange/90" aria-hidden />}
        {camera !== "on" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-white">
            {camera === "starting" ? <p>Starting camera… Allow camera access if your phone asks.</p> : (
              <div className="space-y-2">
                <CameraOff className="mx-auto size-8 text-orange" aria-hidden />
                <p>{camera === "denied" ? "Camera blocked. Allow camera access for this site in your browser settings." : "This browser can't use the camera."}</p>
                <p className="text-sm text-white/80">You can still check people in by name below.</p>
              </div>
            )}
          </div>
        )}
        {result && tone && (
          <button type="button" onClick={() => setResult(undefined)} className={`absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center ${tone.bg}`}>
            {result.member && <Avatar name={result.member.display_name} photo={result.member.photo} size={88} />}
            <span className="font-display text-2xl font-extrabold">{result.walk_in ? "Walk-in registered and checked in" : tone.title}</span>
            {result.member && <span className="text-lg font-semibold">{result.member.display_name}</span>}
            {result.member && <span className="text-sm opacity-90">{result.member.membership_type === "friend" ? "Friend" : result.member.ward}</span>}
            {!["checked_in", "already_checked_in"].includes(result.result) && <span className="text-sm opacity-90">{result.detail}</span>}
          </button>
        )}
      </div>
      <label className="flex items-start gap-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
        <input
          type="checkbox"
          className="mt-1 size-5 accent-orange"
          checked={walkInMode}
          onChange={(e) => { walkInModeRef.current = e.target.checked; setWalkInMode(e.target.checked); }}
        />
        <span>
          <span className="block font-semibold">Register walk-ins at the door</span>
          <span className="block text-sm text-slate">Scanned people are registered and checked in if eligible and the event has space. Events needing approval or pickup choices require registration first.</span>
        </span>
      </label>

      <div className="sr-only" role="status" aria-live="assertive">{tone ? `${tone.title}. ${result?.member?.display_name ?? ""}` : ""}</div>

      <Card className="space-y-3">
        <form onSubmit={search} className="flex items-end gap-2">
          <div className="flex-1">
            <Field label="Check in by name" error={searchError}>
              {(fid, desc) => <input id={fid} aria-describedby={desc} className={inputClass} minLength={2} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />}
            </Field>
          </div>
          <Button type="submit" variant="navy" aria-label="Search" disabled={q.trim().length < 2}><Search className="size-5" aria-hidden /></Button>
        </form>
        {hits && (hits.length === 0 ? <p className="text-sm text-slate">No one with that name registered.</p> : (
          <ul className="divide-y divide-line">
            {hits.map((h) => (
              <li key={h.registration_id} className="flex items-center gap-3 py-2">
                <Avatar name={h.member.display_name} photo={h.member.photo} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{h.member.display_name}</p>
                  <p className="text-xs text-slate">{h.member.ward ?? "Friend"} · {h.checked_in_at ? "checked in" : h.status}</p>
                </div>
                {!h.checked_in_at && h.status === "confirmed" && <Button onClick={() => manual(h)}>Check in</Button>}
              </li>
            ))}
          </ul>
        ))}
      </Card>
      <Notice>Check-in needs a connection. If the signal drops, move closer to Wi-Fi or check people in by name once you&apos;re back online.</Notice>
    </div>
  );
}
