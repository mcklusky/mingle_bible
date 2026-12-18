"use client";

import { CircleDot, Mic, MicOff, Phone, PhoneOff, ScreenShare, ScreenShareOff, Square, Video, VideoOff, Volume1, Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { addVideoLane, canRecord, canShareScreen, recordCall, ringback, fitVideo, onRemoteTracks, openVideoLane, sendVideo, useSpeakerBoost } from "@/components/Calls";
import { Avatar, Button, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

type Person = { id: string; display_name: string; photo: string | null };
type LiveCall = { id: string; video: boolean; people: Person[]; joined: boolean; full: boolean };
type Poll = { ended: boolean; people: Person[]; recording_by: Person | null; signals: { from: string; kind: "offer" | "answer"; sdp: string }[] };

function gathered(pc: RTCPeerConnection) {
  return new Promise<void>((done) => {
    if (pc.iceGatheringState === "complete") return done();
    const t = setTimeout(done, 3000);
    pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); done(); } });
  });
}

function Media({ stream, muted, mirror, className }: { stream: MediaStream; muted?: boolean; mirror?: boolean; className?: string }) {
  return (
    <video autoPlay playsInline muted={muted} ref={(el) => { if (el && el.srcObject !== stream) { el.srcObject = stream; if (!mirror) fitVideo(el); } }}
      className={`${className ?? ""} ${mirror ? "[transform:scaleX(-1)]" : ""}`} />
  );
}

/** Group voice/video call for one interest group: a banner to start or join, and the full-screen call. */
export function GroupCall({ groupId, me }: { groupId: string; me: Person }) {
  const [live, setLive] = useState<LiveCall | null>();
  const [inCall, setInCall] = useState<{ id: string; video: boolean }>();
  const [people, setPeople] = useState<Person[]>([]);
  const [streams, setStreams] = useState<Record<string, MediaStream>>({});
  const [videoOn, setVideoOn] = useState<Record<string, boolean>>({}); // pictures arriving from them (camera or screen)
  const [local, setLocal] = useState<MediaStream>();
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const peers = useRef(new Map<string, RTCPeerConnection>());
  const ice = useRef<RTCIceServer[]>([]);
  const mine = useRef<MediaStream>(undefined);
  const screen = useRef<MediaStreamTrack>(undefined);
  const [sharing, setSharing] = useState(false);
  const [recordingBy, setRecordingBy] = useState<Person | null>(null);
  const recStop = useRef<() => Promise<void>>(undefined);

  const check = useCallback(async () => {
    try { setLive((await api<{ call: LiveCall | null }>(`/api/groups/${groupId}/call/`)).call); } catch { /* keep the last answer */ }
  }, [groupId]);

  useEffect(() => {
    if (inCall) return;
    const first = setTimeout(check, 0);
    const t = setInterval(() => { if (!document.hidden) void check(); }, 10000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [inCall, check]);

  const peer = useCallback((id: string, caller: boolean) => {
    let pc = peers.current.get(id);
    if (pc) return pc;
    pc = new RTCPeerConnection({ iceServers: ice.current });
    // Someone joining while I share my screen gets the screen, not my camera.
    mine.current?.getTracks().forEach((t) => pc!.addTrack(t.kind === "video" && screen.current ? screen.current : t, mine.current!));
    if (caller && mine.current) addVideoLane(pc, mine.current, screen.current);
    onRemoteTracks(pc, (st) => setStreams((s) => ({ ...s, [id]: st })), (on) => setVideoOn((v) => (v[id] === on ? v : { ...v, [id]: on })));
    peers.current.set(id, pc);
    return pc;
  }, []);

  const drop = useCallback((id: string) => {
    peers.current.get(id)?.close();
    peers.current.delete(id);
    setStreams((s) => { const rest = { ...s }; delete rest[id]; return rest; });
  }, []);

  const finish = useCallback((callId?: string, message?: string) => {
    if (callId) void api(`/api/group-calls/${callId}/leave/`, { method: "POST" }).catch(() => {});
    peers.current.forEach((pc) => pc.close());
    peers.current.clear();
    mine.current?.getTracks().forEach((t) => t.stop());
    mine.current = undefined;
    void recStop.current?.(); // leaving while recording still saves the file
    recStop.current = undefined;
    setRecordingBy(null);
    screen.current?.stop();
    screen.current = undefined;
    setSharing(false);
    setInCall(undefined); setPeople([]); setStreams({}); setVideoOn({}); setLocal(undefined); setMuted(false); setCamOff(false); setSpeaker(false);
    setError(message);
  }, []);

  async function join(video: boolean) {
    setBusy(true);
    setError(undefined);
    let callId: string | undefined;
    try {
      const c = await api<LiveCall & { others: Person[] }>(`/api/groups/${groupId}/call/`, { body: { video } });
      callId = c.id;
      mine.current = await navigator.mediaDevices.getUserMedia({
        audio: true, video: c.video ? { facingMode: "user", width: { ideal: 480 }, height: { ideal: 360 } } : false,
      });
      setLocal(mine.current);
      ice.current = (await api<{ ice_servers: RTCIceServer[] }>("/api/calls/ice/")).ice_servers;
      setInCall({ id: c.id, video: c.video });
      setPeople(c.people);
      // I'm the newcomer: I call everyone already here; they only answer.
      await Promise.all(c.others.map(async (o) => {
        const pc = peer(o.id, true);
        await pc.setLocalDescription(await pc.createOffer());
        await gathered(pc);
        await api(`/api/group-calls/${c.id}/signal/`, { body: { to: o.id, kind: "offer", sdp: pc.localDescription?.sdp } }).catch(() => drop(o.id));
      }));
    } catch (e) {
      finish(callId, e instanceof ApiError ? e.message : e instanceof DOMException ? "Allow the microphone (and camera) to join the call." : "Couldn't join the call.");
    } finally {
      setBusy(false);
    }
  }

  // While in the call: stay counted, answer newcomers' offers, take answers, and drop people who left.
  const callId = inCall?.id;
  useEffect(() => {
    if (!callId) return;
    let stopped = false;
    const tick = async () => {
      try {
        const p = await api<Poll>(`/api/group-calls/${callId}/poll/`);
        if (stopped) return;
        if (p.ended) return finish(undefined, "The call has ended.");
        setPeople(p.people);
        setRecordingBy(p.recording_by);
        const ids = new Set(p.people.map((x) => x.id));
        [...peers.current.keys()].filter((id) => !ids.has(id)).forEach(drop);
        for (const s of p.signals) {
          if (s.kind === "offer") {
            drop(s.from); // a fresh offer replaces any old connection
            const pc = peer(s.from, false);
            await pc.setRemoteDescription({ type: "offer", sdp: s.sdp });
            openVideoLane(pc);
            if (screen.current && !mine.current?.getVideoTracks().length) sendVideo([pc], screen.current);
            await pc.setLocalDescription(await pc.createAnswer());
            await gathered(pc);
            await api(`/api/group-calls/${callId}/signal/`, { body: { to: s.from, kind: "answer", sdp: pc.localDescription?.sdp } }).catch(() => {});
          } else {
            const pc = peers.current.get(s.from);
            if (pc && !pc.remoteDescription) await pc.setRemoteDescription({ type: "answer", sdp: s.sdp });
          }
        }
      } catch { /* a missed poll is fine */ }
    };
    void tick();
    const t = setInterval(tick, 1500);
    return () => { stopped = true; clearInterval(t); };
  }, [callId, peer, drop, finish]);

  // Leaving the page leaves the call.
  const leaveRef = useRef(finish);
  const callIdRef = useRef<string>(undefined);
  useEffect(() => { leaveRef.current = finish; callIdRef.current = callId; }, [finish, callId]);
  useEffect(() => () => { if (mine.current) leaveRef.current(callIdRef.current); }, []);

  useSpeakerBoost(speaker, Object.values(streams));

  // Arrived from the in-app "started a call" alert (?join=1): join it straight away.
  const autoJoin = useRef(false);
  useEffect(() => {
    if (autoJoin.current || !live || live.joined || live.full || inCall) return;
    if (new URLSearchParams(location.search).get("join") !== "1") return;
    autoJoin.current = true;
    history.replaceState(null, "", location.pathname);
    const video = live.video;
    setTimeout(() => void join(video), 0);
  });

  // Ringback while you're alone in the call, until someone joins (at most 45 s, like a 1-to-1 call).
  const alone = !!inCall && people.length <= 1;
  useEffect(() => {
    if (!alone) return;
    const stop = ringback();
    const t = setTimeout(stop, 45_000);
    return () => { clearTimeout(t); stop(); };
  }, [alone]);

  async function toggleRecording() {
    if (!inCall) return;
    const url = `/api/group-calls/${inCall.id}/recording/`;
    if (recStop.current) {
      const stop = recStop.current;
      recStop.current = undefined;
      setRecordingBy(null);
      await api(url, { body: { on: false } }).catch(() => {});
      await stop();
      return;
    }
    try {
      await api(url, { body: { on: true } });
      // shortcut: group recordings keep everyone's voices but no video (no grid compositing yet).
      recStop.current = recordCall([local, ...Object.values(streams)]);
      setRecordingBy(me);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't start recording.");
    }
  }

  async function shareScreen() {
    if (screen.current) return stopShare();
    try {
      const track = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 10 } })).getVideoTracks()[0];
      if (!mine.current) { track.stop(); return; }
      sendVideo(peers.current.values(), track);
      track.onended = stopShare; // the browser's own "Stop sharing" button
      screen.current = track;
      setSharing(true);
    } catch { /* they closed the picker */ }
  }

  function stopShare() {
    const track = screen.current;
    screen.current = undefined;
    setSharing(false);
    track?.stop();
    sendVideo(peers.current.values(), mine.current?.getVideoTracks()[0]);
  }

  function toggle(kind: "audio" | "video") {
    (kind === "audio" ? local?.getAudioTracks() : local?.getVideoTracks())?.forEach((t) => { t.enabled = !t.enabled; });
    if (kind === "audio") setMuted((m) => !m); else setCamOff((c) => !c);
  }

  const round = "grid size-14 place-items-center rounded-full sm:size-16";
  const label = "flex flex-col items-center gap-1.5 text-xs text-white/90";
  const names = (live?.people ?? []).map((p) => p.display_name.split(" ")[0]);

  return (
    <>
      {!inCall && (
        <div className="flex flex-wrap items-center gap-2">
          {live && !live.joined ? (
            <>
              <p className="flex-1 text-sm font-semibold text-ink">
                <span className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-red-600 align-middle" aria-hidden />
                {live.video ? "Video" : "Voice"} call going on · {names.slice(0, 3).join(", ")}{names.length > 3 ? ` +${names.length - 3}` : ""}
              </p>
              <Button busy={busy} disabled={live.full} onClick={() => join(live.video)}>{live.full ? "Call is full" : "Join call"}</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" busy={busy} onClick={() => join(false)}><Phone className="size-4" aria-hidden /> Group voice call</Button>
              <Button variant="ghost" busy={busy} onClick={() => join(true)}><Video className="size-4" aria-hidden /> Group video call</Button>
            </>
          )}
          {error && <div className="w-full"><Notice tone="warn">{error}</Notice></div>}
        </div>
      )}
      {inCall && (
        <div role="dialog" aria-modal="true" aria-label="Group call" className="fixed inset-0 z-[100] flex flex-col bg-navy px-3 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4 text-white">
          <p className="pb-3 text-center text-sm text-white/80" aria-live="polite">
            {people.length <= 1 ? "Waiting for others to join…" : `${people.length} people in the call`}
            {recordingBy && (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 font-semibold text-white" role="status">
                <span className="size-1.5 animate-pulse rounded-full bg-white" aria-hidden />
                {recordingBy.id === me.id ? "You're recording (voices only)" : `${recordingBy.display_name} is recording`}
              </span>
            )}
            {sharing && <span className="ml-2 rounded-full bg-orange px-2 py-0.5 font-semibold text-on-accent">You&apos;re sharing your screen</span>}
          </p>
          <ul className={`grid flex-1 auto-rows-fr gap-2 ${people.length > 2 ? "grid-cols-2" : "grid-cols-1"}`} aria-label="People in the call">
            {people.map((p) => {
              const isMe = p.id === me.id;
              const stream = isMe ? local : streams[p.id];
              const showVideo = stream && (isMe ? inCall.video && !camOff : inCall.video || videoOn[p.id]);
              return (
                <li key={p.id} className="relative grid min-h-0 place-items-center overflow-hidden rounded-2xl bg-white/10">
                  {stream && (
                    <Media stream={stream} muted={isMe || speaker} mirror={isMe} className={showVideo ? "absolute inset-0 size-full object-cover" : "hidden"} />
                  )}
                  {!showVideo && <Avatar name={p.display_name} photo={p.photo} size={72} />}
                  <span className="absolute bottom-2 left-2 rounded-full bg-black/50 px-2 py-0.5 text-xs">
                    {isMe ? "You" : p.display_name}{!isMe && !stream ? " · connecting…" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap justify-center gap-4 pt-4">
            <span className={label}>
              <button type="button" onClick={() => toggle("audio")} aria-pressed={muted} aria-label="Mute"
                className={`${round} ${muted ? "bg-white text-navy" : "bg-white/20"}`}>{muted ? <MicOff className="size-6" aria-hidden /> : <Mic className="size-6" aria-hidden />}</button>
              <span aria-hidden>{muted ? "Muted" : "Mute"}</span>
            </span>
            <span className={label}>
              <button type="button" onClick={() => setSpeaker((v) => !v)} aria-pressed={speaker} aria-label="Speaker"
                className={`${round} ${speaker ? "bg-white text-navy" : "bg-white/20"}`}>{speaker ? <Volume2 className="size-6" aria-hidden /> : <Volume1 className="size-6" aria-hidden />}</button>
              <span aria-hidden>Speaker</span>
            </span>
            {inCall.video && (
              <span className={label}>
                <button type="button" onClick={() => toggle("video")} aria-pressed={camOff} aria-label="Camera off"
                  className={`${round} ${camOff ? "bg-white text-navy" : "bg-white/20"}`}>{camOff ? <VideoOff className="size-6" aria-hidden /> : <Video className="size-6" aria-hidden />}</button>
                <span aria-hidden>Camera</span>
              </span>
            )}
            {canRecord() && (!recordingBy || recordingBy.id === me.id) && (
              <span className={label}>
                <button type="button" onClick={toggleRecording} aria-pressed={!!recordingBy} aria-label="Record call"
                  className={`${round} ${recordingBy ? "bg-white text-red-600" : "bg-white/20"}`}>{recordingBy ? <Square className="size-6" aria-hidden /> : <CircleDot className="size-6" aria-hidden />}</button>
                <span aria-hidden>{recordingBy ? "Stop rec" : "Record"}</span>
              </span>
            )}
            {canShareScreen() && (
              <span className={label}>
                <button type="button" onClick={shareScreen} aria-pressed={sharing} aria-label="Share screen"
                  className={`${round} ${sharing ? "bg-white text-navy" : "bg-white/20"}`}>{sharing ? <ScreenShareOff className="size-6" aria-hidden /> : <ScreenShare className="size-6" aria-hidden />}</button>
                <span aria-hidden>{sharing ? "Stop sharing" : "Share"}</span>
              </span>
            )}
            <span className={label}>
              <button type="button" onClick={() => finish(inCall.id)} className={`${round} bg-red-600`} aria-label="Leave call"><PhoneOff className="size-7" aria-hidden /></button>
              <span aria-hidden>Leave</span>
            </span>
          </div>
        </div>
      )}
    </>
  );
}
