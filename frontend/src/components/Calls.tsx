"use client";

import { CircleDot, Mic, MicOff, Phone, PhoneOff, Users, ScreenShare, ScreenShareOff, Square, Video, VideoOff, Volume1, Volume2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { Avatar } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { REFRESH } from "@/lib/useBadges";

type Person = { id: string; display_name: string; photo: string | null };
type GroupRing = { id: string; video: boolean; group: { id: string; name: string }; started_by: Person };
type CallInfo = {
  id: string; video: boolean; state: string; outgoing: boolean; user: Person;
  offer: string | null; answer: string | null; recording_by?: Person | null;
};
type Phase = "incoming" | "calling" | "connecting" | "live";

const CallContext = createContext<{ start: (user: Person, video: boolean) => void } | null>(null);

export function useCalls() {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error("useCalls outside CallProvider");
  return ctx;
}

const ENDED: Record<string, string> = { ended: "Call ended", missed: "No answer", declined: "Call declined" };

/** Wait until the browser has found its network routes, so the offer/answer carries them (no trickle ICE). */
function gathered(pc: RTCPeerConnection) {
  return new Promise<void>((done) => {
    if (pc.iceGatheringState === "complete") return done();
    const t = setTimeout(done, 3000);
    pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); done(); } });
  });
}

/** A soft two-beep ring plus vibration while a call is ringing in. */
/** One note: soft attack, fade over `decay` s, plus a faint overtone for a bell-like edge. */
function note(ctx: AudioContext, hz: number, at: number, vol: number, decay: number, overtone = 0) {
  for (const [mult, v] of [[1, vol], [4, overtone]] as const) {
    if (!v) continue;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = hz * mult;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(v, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    o.connect(g).connect(ctx.destination);
    o.start(at); o.stop(at + decay + 0.02);
  }
}

/** Ringtones people can pick on their profile (saved on this device). Each plays one ~1.5 s round. */
const TUNES = {
  bells: { label: "Bells", play: (ctx: AudioContext, t: number) => {
    const tune = [659, 784, 1047, 784];
    tune.concat(tune).forEach((hz, i) => note(ctx, hz, t + i * 0.17 + (i >= tune.length ? 0.25 : 0), 0.35, 0.4, 0.05));
  } },
  classic: { label: "Classic phone", play: (ctx: AudioContext, t: number) => {
    for (const at of [0, 0.6]) for (const hz of [400, 450]) note(ctx, hz, t + at, 0.2, 0.45);
  } },
  chime: { label: "Chime", play: (ctx: AudioContext, t: number) => {
    [1319, 1047, 880, 659].forEach((hz, i) => note(ctx, hz, t + i * 0.28, 0.3, 0.9, 0.03));
  } },
  soft: { label: "Soft", play: (ctx: AudioContext, t: number) => {
    [523, 659, 523, 659].forEach((hz, i) => note(ctx, hz, t + i * 0.35, 0.18, 0.6));
  } },
  silent: { label: "Vibrate only", play: () => {} },
};
export type Ringtone = keyof typeof TUNES;
export const RINGTONES = Object.entries(TUNES).map(([value, t]) => ({ value: value as Ringtone, label: t.label }));
export const readRingtone = (): Ringtone => readChoice("mb.ringtone", TUNES, "bells");
export const saveRingtone = (r: Ringtone) => saveSound("ringtone", r);
export const readGroupRingtone = (): Ringtone => readChoice("mb.groupringtone", TUNES, "chime");
export const saveGroupRingtone = (r: Ringtone) => saveSound("groupringtone", r);

/** Keep a sound choice on this device and in the account, so it follows the member. */
function saveSound(key: string, value: string) {
  localStorage.setItem(`mb.${key}`, value);
  api("/api/me/", { method: "PATCH", body: { sounds: { [key]: value } } }).catch(() => {});
}

function readChoice<K extends string>(key: string, table: Record<K, unknown>, fallback: K): K {
  const v = localStorage.getItem(key);
  return v && v in table ? (v as K) : fallback;
}

/** Play one round of a ringtone, for the picker's preview button. */
export function previewRingtone(r: Ringtone) {
  navigator.vibrate?.([400, 200, 400]);
  let ctx: AudioContext;
  try { ctx = new AudioContext(); } catch { return; }
  TUNES[r].play(ctx, ctx.currentTime + 0.05);
  setTimeout(() => void ctx.close(), 2500);
}

/** A steady tone (no fade), like a phone network's ringback. */
function steady(ctx: AudioContext, hzs: number[], at: number, len: number, vol: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.02);
  g.gain.setValueAtTime(vol, at + len - 0.02);
  g.gain.linearRampToValueAtTime(0.0001, at + len);
  g.connect(ctx.destination);
  for (const hz of hzs) {
    const o = ctx.createOscillator();
    o.frequency.value = hz;
    o.connect(g); o.start(at); o.stop(at + len + 0.02);
  }
}

/** What callers hear while it rings, chosen on their profile (saved on this device). One round every 3 s. */
const RINGBACK_TUNES = {
  double: { label: "Double ring", play: (ctx: AudioContext, t: number) => { for (const at of [0, 0.6]) steady(ctx, [400, 450], t + at, 0.4, 0.08); } },
  long: { label: "Long ring", play: (ctx: AudioContext, t: number) => steady(ctx, [425], t, 1, 0.08) },
  beeps: { label: "Soft beeps", play: (ctx: AudioContext, t: number) => { for (const at of [0, 0.5]) note(ctx, 880, t + at, 0.1, 0.3); } },
  silent: { label: "Silent", play: () => {} },
};
export type Ringback = keyof typeof RINGBACK_TUNES;
export const RINGBACKS = Object.entries(RINGBACK_TUNES).map(([value, t]) => ({ value: value as Ringback, label: t.label }));
export const readRingback = (): Ringback => readChoice("mb.ringback", RINGBACK_TUNES, "double");
export const saveRingback = (r: Ringback) => saveSound("ringback", r);

export function previewRingback(r: Ringback) {
  let ctx: AudioContext;
  try { ctx = new AudioContext(); } catch { return; }
  RINGBACK_TUNES[r].play(ctx, ctx.currentTime + 0.05);
  setTimeout(() => void ctx.close(), 2500);
}

function ring(choice: Ringtone = readRingtone()) {
  let ctx: AudioContext | undefined;
  try { ctx = new AudioContext(); } catch { /* no audio */ }
  const tune = TUNES[choice];
  // Opened from a notification, the browser may start audio paused until the first tap.
  const wake = () => void ctx?.resume();
  document.addEventListener("pointerdown", wake, { once: true });
  const play = () => {
    navigator.vibrate?.([400, 200, 400, 200, 400]);
    if (!ctx) return;
    wake();
    tune.play(ctx, ctx.currentTime);
  };
  play();
  const t = setInterval(play, 3000);
  return () => { clearInterval(t); document.removeEventListener("pointerdown", wake); navigator.vibrate?.(0); void ctx?.close(); };
}

/** Short sounds for a new message while the app is open, chosen on the profile (saved on this device). */
const MESSAGE_TUNES = {
  ding: { label: "Ding", play: (ctx: AudioContext, t: number) => note(ctx, 988, t, 0.3, 0.6, 0.04) },
  chirp: { label: "Chirp", play: (ctx: AudioContext, t: number) => { note(ctx, 988, t, 0.25, 0.25); note(ctx, 1319, t + 0.12, 0.25, 0.35); } },
  pop: { label: "Pop", play: (ctx: AudioContext, t: number) => note(ctx, 587, t, 0.35, 0.15) },
  sparkle: { label: "Sparkle", play: (ctx: AudioContext, t: number) => { [1047, 1319, 1568].forEach((hz, i) => note(ctx, hz, t + i * 0.08, 0.2, 0.3)); } },
  silent: { label: "Silent", play: () => {} },
};
export type MessageTone = keyof typeof MESSAGE_TUNES;
export const MESSAGE_TONES = Object.entries(MESSAGE_TUNES).map(([value, t]) => ({ value: value as MessageTone, label: t.label }));
export const readMessageTone = (): MessageTone => readChoice("mb.messagetone", MESSAGE_TUNES, "ding");
export const saveMessageTone = (r: MessageTone) => saveSound("messagetone", r);
export const readNotifyTone = (): MessageTone => readChoice("mb.notifytone", MESSAGE_TUNES, "chirp");
export const saveNotifyTone = (r: MessageTone) => saveSound("notifytone", r);
export const readRequestTone = (): MessageTone => readChoice("mb.requesttone", MESSAGE_TUNES, "pop");
export const saveRequestTone = (r: MessageTone) => saveSound("requesttone", r);
export const readReelTone = (): MessageTone => readChoice("mb.reeltone", MESSAGE_TUNES, "sparkle");
export const saveReelTone = (r: MessageTone) => saveSound("reeltone", r);
export const readStatusTone = (): MessageTone => readChoice("mb.statustone", MESSAGE_TUNES, "pop");
export const saveStatusTone = (r: MessageTone) => saveSound("statustone", r);
export const readPostTone = (): MessageTone => readChoice("mb.posttone", MESSAGE_TUNES, "ding");
export const savePostTone = (r: MessageTone) => saveSound("posttone", r);
export function playMessageTone(r: MessageTone = readMessageTone()) {
  if (r === "silent") return;
  let ctx: AudioContext;
  try { ctx = new AudioContext(); } catch { return; }
  MESSAGE_TUNES[r].play(ctx, ctx.currentTime + 0.05);
  setTimeout(() => void ctx.close(), 1500);
}

/** The caller's ringback while it rings (their chosen sound). */
export function ringback() {
  let ctx: AudioContext | undefined;
  try { ctx = new AudioContext(); } catch { return () => {}; }
  const tune = RINGBACK_TUNES[readRingback()];
  const play = () => tune.play(ctx, ctx.currentTime);
  play();
  const t = setInterval(play, 3000);
  let done = false;
  return () => { if (done) return; done = true; clearInterval(t); void ctx?.close(); };
}

/** Phones' browsers can't share their screen (they can watch one); computers can. */
export const canShareScreen = () => !!navigator.mediaDevices?.getDisplayMedia;

/** Send `track` as the video on each connection instead of the camera (no renegotiation needed). */
export function sendVideo(pcs: Iterable<RTCPeerConnection>, track: MediaStreamTrack | undefined) {
  for (const pc of pcs) void videoLane(pc)?.sender.replaceTrack(track ?? null).catch(() => {});
}

/** The connection's video lane. Voice calls open an empty one too, so a screen can be shared without reconnecting. */
const videoLane = (pc: RTCPeerConnection) => pc.getTransceivers().find((t) => t.receiver.track.kind === "video");

/** Caller side of a voice call: add the empty video lane (or the screen, if already sharing) to the offer. */
export function addVideoLane(pc: RTCPeerConnection, stream: MediaStream, screen?: MediaStreamTrack) {
  if (!stream.getVideoTracks().length) pc.addTransceiver(screen ?? "video", { direction: "sendrecv", streams: [stream] });
}

/** Answer side: the offer's video lane arrives receive-only; open it both ways so either side can share. */
export function openVideoLane(pc: RTCPeerConnection) {
  const t = videoLane(pc);
  if (t && t.direction === "recvonly") t.direction = "sendrecv";
}

/** Collect a connection's incoming tracks into one stream (a voice call's video lane may arrive without one),
 * and report whether pictures are actually arriving (a stopped share leaves no "mute" event, so count frames). */
export function onRemoteTracks(pc: RTCPeerConnection, onStream: (s: MediaStream) => void, onVideo: (on: boolean) => void) {
  const stream = new MediaStream();
  pc.ontrack = (e) => {
    if (!stream.getTracks().includes(e.track)) stream.addTrack(e.track);
    onStream(stream);
    if (e.track.kind === "video") {
      let last = -1;
      const timer = setInterval(async () => {
        if (pc.signalingState === "closed") return clearInterval(timer);
        let frames = 0;
        (await e.receiver.getStats()).forEach((r) => { if (r.type === "inbound-rtp") frames = r.framesDecoded ?? 0; });
        onVideo(last >= 0 && frames > last);
        last = frames;
      }, 1500);
    }
  };
}

/** Show a shared screen (wide) whole; let cameras fill the tile. */
export function fitVideo(el: HTMLVideoElement) {
  el.onresize = () => { el.style.objectFit = el.videoWidth > el.videoHeight * 1.5 ? "contain" : "cover"; };
}

export const canRecord = () => typeof MediaRecorder !== "undefined";

/** Record a call on this device: everyone's voices mixed together, plus one video track if given.
 * Returns stop(), which saves the file to the phone or computer (nothing goes to our server). */
export function recordCall(voices: (MediaStream | undefined)[], video?: MediaStreamTrack) {
  const ctx = new AudioContext();
  const mix = ctx.createMediaStreamDestination();
  voices.forEach((s) => { if (s?.getAudioTracks().length) ctx.createMediaStreamSource(s).connect(mix); });
  void ctx.resume();
  const types = video ? ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"] : ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(new MediaStream([...mix.stream.getAudioTracks(), ...(video ? [video] : [])]),
    { mimeType, audioBitsPerSecond: 48_000, videoBitsPerSecond: 600_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.start(1000);
  return () => new Promise<void>((done) => {
    rec.onstop = () => {
      void ctx.close();
      const type = rec.mimeType || mimeType || "audio/webm";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(chunks, { type }));
      a.download = `Mingle Bible call ${new Date().toLocaleString("en-GB").replace(/[/:]/g, "-").replace(",", "")}.${type.includes("mp4") ? "mp4" : "webm"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
      done();
    };
    if (rec.state === "inactive") rec.onstop(new Event("stop")); else rec.stop();
  });
}

/** Speaker: play the other people louder (gain + limiter), and use the phone's loudspeaker output where the
 * browser lets us pick it. While on, mute the call's own media elements (the sound comes from here instead).
 * shortcut: browsers don't expose the earpiece/speaker switch itself; most phones already play web calls on the
 * loudspeaker, so this mainly makes quiet calls louder. */
export function useSpeakerBoost(on: boolean, streams: MediaStream[]) {
  const key = streams.map((s) => s.id).join();
  const latest = useRef(streams);
  useEffect(() => { latest.current = streams; });
  useEffect(() => {
    const withAudio = latest.current.filter((s) => s.getAudioTracks().length);
    if (!on || !withAudio.length) return;
    const ctx = new AudioContext();
    const gain = ctx.createGain(), limit = ctx.createDynamicsCompressor();
    gain.gain.value = 3;
    gain.connect(limit).connect(ctx.destination);
    withAudio.forEach((s) => ctx.createMediaStreamSource(s).connect(gain));
    void ctx.resume();
    void navigator.mediaDevices.enumerateDevices().then((ds) => {
      const out = ds.find((d) => d.kind === "audiooutput" && /speaker/i.test(d.label));
      const sink = (ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> }).setSinkId;
      if (out && sink) void sink.call(ctx, out.deviceId).catch(() => {});
    }).catch(() => {});
    return () => { void ctx.close(); };
  }, [on, key]);
}

export function CallProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [call, setCall] = useState<CallInfo>();
  const [groupRing, setGroupRing] = useState<GroupRing>();
  const dismissed = useRef(new Set<string>());
  const lastMessage = useRef<string | null>(undefined);
  const lastNote = useRef<string | null>(undefined);
  const lastRequest = useRef<string | null>(undefined);
  const lastReel = useRef<string | null>(undefined);
  const lastStatus = useRef<string | null>(undefined);
  const lastPost = useRef<string | null>(undefined);
  const [phase, setPhase] = useState<Phase>();
  const [local, setLocal] = useState<MediaStream>();
  const [remote, setRemote] = useState<MediaStream>();
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [since, setSince] = useState<number>();
  const [now, setNow] = useState(0);
  const [note, setNote] = useState<string>();
  const pc = useRef<RTCPeerConnection>(undefined);
  const stream = useRef<MediaStream>(undefined);
  const screen = useRef<MediaStreamTrack>(undefined);
  const [sharing, setSharing] = useState(false);
  const [remoteVideo, setRemoteVideo] = useState(false); // pictures arriving (camera, or a shared screen)
  const [recordingBy, setRecordingBy] = useState<Person | null>(null);
  const recStop = useRef<() => Promise<void>>(undefined);

  const cleanup = useCallback((message?: string) => {
    void recStop.current?.(); // hanging up while recording still saves the file
    recStop.current = undefined;
    setRecordingBy(null);
    stream.current?.getTracks().forEach((t) => t.stop());
    screen.current?.stop();
    screen.current = undefined;
    setSharing(false);
    setRemoteVideo(false);
    pc.current?.close();
    pc.current = stream.current = undefined;
    setCall(undefined); setPhase(undefined); setLocal(undefined); setRemote(undefined);
    setMuted(false); setCamOff(false); setSpeaker(false); setSince(undefined);
    setNote(message);
    if (message) setTimeout(() => setNote(undefined), 3000);
  }, []);

  const hangUp = useCallback((id: string | undefined, message = "Call ended") => {
    if (id) void api(`/api/calls/${id}/end/`, { method: "POST" }).catch(() => {});
    cleanup(message);
  }, [cleanup]);

  async function connect(video: boolean, caller: boolean) {
    const media = await navigator.mediaDevices.getUserMedia({
      audio: true, video: video ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } : false,
    });
    stream.current = media;
    setLocal(media);
    const { ice_servers } = await api<{ ice_servers: RTCIceServer[] }>("/api/calls/ice/");
    const peer = new RTCPeerConnection({ iceServers: ice_servers });
    media.getTracks().forEach((t) => peer.addTrack(t, media));
    if (caller) addVideoLane(peer, media);
    onRemoteTracks(peer, setRemote, setRemoteVideo);
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "connected") { setPhase("live"); setSince((s) => s ?? Date.now()); }
      if (peer.connectionState === "failed") setNote("Connection lost. Hang up and try again.");
    };
    pc.current = peer;
    return peer;
  }

  const start = useCallback(async (user: Person, video: boolean) => {
    if (pc.current || call) return;
    setNote(undefined);
    setCall({ id: "", video, state: "ringing", outgoing: true, user, offer: null, answer: null });
    setPhase("calling");
    try {
      const peer = await connect(video, true);
      await peer.setLocalDescription(await peer.createOffer());
      await gathered(peer);
      const offer = peer.localDescription?.sdp;
      if (pc.current !== peer) return; // hung up meanwhile
      const created = await api<CallInfo>("/api/calls/", { body: { user: user.id, video, offer } });
      if (pc.current !== peer) { void api(`/api/calls/${created.id}/end/`, { method: "POST" }).catch(() => {}); return; }
      setCall(created);
    } catch (e) {
      cleanup(e instanceof ApiError ? e.message : e instanceof DOMException ? `Allow the microphone${video ? " and camera" : ""} to call.` : "The call couldn't start.");
    }
  }, [call, cleanup]);

  async function accept() {
    if (!call?.offer) return;
    setPhase("connecting");
    try {
      const peer = await connect(call.video, false);
      await peer.setRemoteDescription({ type: "offer", sdp: call.offer });
      openVideoLane(peer);
      await peer.setLocalDescription(await peer.createAnswer());
      await gathered(peer);
      await api(`/api/calls/${call.id}/answer/`, { body: { answer: peer.localDescription?.sdp } });
    } catch (e) {
      hangUp(call.id, e instanceof ApiError ? e.message : e instanceof DOMException ? `Allow the microphone${call.video ? " and camera" : ""} to answer.` : "The call couldn't connect.");
    }
  }

  // Something ringing for me? Checked every 4 s while the app is open and I'm not on a call.
  useEffect(() => {
    if (call) return;
    const check = async () => {
      if (document.hidden) return;
      try {
        const r = await api<{ call: CallInfo | null; group_call: GroupRing | null; latest_message: string | null;
          latest_notification: string | null; latest_request: string | null; latest_reel_activity: string | null;
          latest_status_comment: string | null; latest_post_activity: string | null }>("/api/calls/incoming/");
        // Something new since last time (not on the first check): one sound, and update the badges now.
        const isNew = (v: string | null, last: string | null | undefined) => !!v && last !== undefined && v !== last;
        const newMessage = isNew(r.latest_message, lastMessage.current);
        const newNote = isNew(r.latest_notification, lastNote.current);
        const newRequest = isNew(r.latest_request, lastRequest.current);
        const newReel = isNew(r.latest_reel_activity, lastReel.current);
        const newStatus = isNew(r.latest_status_comment, lastStatus.current);
        const newPost = isNew(r.latest_post_activity, lastPost.current);
        lastMessage.current = r.latest_message;
        lastNote.current = r.latest_notification;
        lastRequest.current = r.latest_request;
        lastReel.current = r.latest_reel_activity;
        lastStatus.current = r.latest_status_comment;
        lastPost.current = r.latest_post_activity;
        if (newMessage) playMessageTone();
        else if (newRequest) playMessageTone(readRequestTone()); // its notification arrives too: one sound only
        else if (newReel) playMessageTone(readReelTone()); // a comment's notification too
        else if (newStatus) playMessageTone(readStatusTone());
        else if (newPost) playMessageTone(readPostTone());
        else if (newNote && !r.call && !r.group_call) playMessageTone(readNotifyTone()); // calls ring instead
        if (newMessage || newNote || newRequest) window.dispatchEvent(new Event(REFRESH));
        if (r.call) { setCall(r.call); setPhase("incoming"); setGroupRing(undefined); return; }
        const g = r.group_call;
        setGroupRing(g && !dismissed.current.has(g.id) ? g : undefined);
      } catch { /* offline: try again next time */ }
    };
    const t = setInterval(check, 4000);
    return () => clearInterval(t);
  }, [call]);

  // Follow the current call: the answer arriving, or the other person hanging up.
  const id = call?.id;
  useEffect(() => {
    if (!id) return;
    const t = setInterval(async () => {
      try {
        const c = await api<CallInfo>(`/api/calls/${id}/`);
        if (ENDED[c.state]) return hangUp(undefined, ENDED[c.state]);
        setRecordingBy(c.recording_by ?? null);
        const peer = pc.current;
        if (c.outgoing && c.answer && peer && !peer.remoteDescription) {
          await peer.setRemoteDescription({ type: "answer", sdp: c.answer });
          setPhase("connecting");
        }
      } catch { /* a missed poll is fine */ }
    }, 1500);
    return () => clearInterval(t);
  }, [id, hangUp]);

  useEffect(() => (phase === "incoming" ? ring() : phase === "calling" ? ringback() : undefined), [phase]);
  const groupRingId = groupRing?.id;
  useEffect(() => (groupRingId ? ring(readGroupRingtone()) : undefined), [groupRingId]);

  function answerGroup(join: boolean) {
    if (!groupRing) return;
    dismissed.current.add(groupRing.id);
    setGroupRing(undefined);
    if (join) router.push(`/groups/${groupRing.group.id}?join=1`);
  }
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);

  useSpeakerBoost(speaker, remote ? [remote] : []);

  async function shareScreen() {
    if (screen.current) return stopShare();
    try {
      const track = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 10 } })).getVideoTracks()[0];
      if (!pc.current) { track.stop(); return; }
      sendVideo([pc.current], track);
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
    if (pc.current) sendVideo([pc.current], stream.current?.getVideoTracks()[0]);
  }

  async function toggleRecording() {
    if (!call) return;
    if (recStop.current) {
      const stop = recStop.current;
      recStop.current = undefined;
      setRecordingBy(null);
      await api(`/api/calls/${call.id}/recording/`, { body: { on: false } }).catch(() => {});
      await stop();
      return;
    }
    try {
      const c = await api<CallInfo>(`/api/calls/${call.id}/recording/`, { body: { on: true } });
      recStop.current = recordCall([local, remote], call.video ? remote?.getVideoTracks()[0] : undefined);
      setRecordingBy(c.recording_by ?? null);
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : "Couldn't start recording.");
    }
  }

  function toggle(kind: "audio" | "video") {
    const tracks = kind === "audio" ? local?.getAudioTracks() : local?.getVideoTracks();
    tracks?.forEach((t) => { t.enabled = !t.enabled; });
    if (kind === "audio") setMuted((m) => !m); else setCamOff((c) => !c);
  }

  const secs = since ? Math.max(0, Math.floor((now - since) / 1000)) : 0;
  const status = phase === "incoming" ? `Incoming ${call?.video ? "video" : "voice"} call`
    : phase === "calling" ? "Calling…" : phase === "connecting" ? "Connecting…"
    : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const showRemoteVideo = (call?.video || remoteVideo) && remote && phase === "live";
  const round = "grid size-14 place-items-center rounded-full sm:size-16";
  const label = "flex flex-col items-center gap-1.5 text-xs text-white/90 [text-shadow:0_1px_4px_rgb(0_0_0/0.5)]";

  return (
    <CallContext.Provider value={{ start }}>
      {children}
      {groupRing && !call && (
        <div role="alertdialog" aria-label={`${groupRing.started_by.display_name} started a group call`}
          className="fixed inset-x-3 top-[calc(4.5rem+env(safe-area-inset-top))] z-[100] mx-auto max-w-md rounded-2xl bg-navy p-4 text-white shadow-xl">
          <div className="flex items-center gap-3">
            <Avatar name={groupRing.started_by.display_name} photo={groupRing.started_by.photo} size={44} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{groupRing.started_by.display_name} started a {groupRing.video ? "video" : "voice"} call</p>
              <p className="flex items-center gap-1 truncate text-sm text-white/80"><Users className="size-4 shrink-0" aria-hidden /> {groupRing.group.name}</p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => answerGroup(false)} className="min-h-11 rounded-xl bg-white/10 font-semibold hover:bg-white/20">Dismiss</button>
            <button type="button" onClick={() => answerGroup(true)} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-green-600 font-semibold hover:bg-green-700">
              {groupRing.video ? <Video className="size-4" aria-hidden /> : <Phone className="size-4" aria-hidden />} Join
            </button>
          </div>
        </div>
      )}
      {note && !call && (
        <div role="status" className="fixed inset-x-0 top-20 z-[100] mx-auto w-fit rounded-full bg-ink px-4 py-2 text-sm text-white shadow-lg">{note}</div>
      )}
      {call && (
        <div role="dialog" aria-modal="true" aria-label={`${call.video ? "Video" : "Voice"} call with ${call.user.display_name}`}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-between bg-navy px-6 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-16 text-white">
          {remote && (
            <video autoPlay playsInline muted={speaker} ref={(el) => { if (el && el.srcObject !== remote) { el.srcObject = remote; fitVideo(el); } }}
              className={showRemoteVideo ? "absolute inset-0 size-full object-cover" : "hidden"} />
          )}
          <div className="relative flex flex-col items-center gap-3 text-center">
            {!showRemoteVideo && <Avatar name={call.user.display_name} photo={call.user.photo} size={112} />}
            <h2 className="font-display text-2xl font-bold [text-shadow:0_1px_4px_rgb(0_0_0/0.5)]">{call.user.display_name}</h2>
            <p className="text-white/80 [text-shadow:0_1px_4px_rgb(0_0_0/0.5)]" aria-live="polite">{status}</p>
            {note && <p className="rounded-full bg-black/40 px-3 py-1 text-sm">{note}</p>}
            {recordingBy && (
              <p className="flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-sm font-semibold" role="status">
                <span className="size-2 animate-pulse rounded-full bg-white" aria-hidden />
                {recordingBy.id === call.user.id ? `${call.user.display_name} is recording this call` : "You're recording · saves to this device when you stop"}
              </p>
            )}
            {sharing && <p className="rounded-full bg-orange px-3 py-1 text-sm font-semibold text-on-accent">You&apos;re sharing your screen</p>}
          </div>
          {call.video && local && !camOff && !sharing && (
            <video autoPlay playsInline muted ref={(el) => { if (el && el.srcObject !== local) el.srcObject = local; }}
              className="absolute bottom-36 right-4 h-40 w-28 rounded-xl object-cover ring-2 ring-white/60 [transform:scaleX(-1)]" aria-label="Your camera" />
          )}
          {phase === "incoming" ? (
            <div className="relative flex gap-16">
              <span className={label}>
                <button type="button" onClick={() => hangUp(call.id, "")} className={`${round} bg-red-600`} aria-label="Decline"><PhoneOff className="size-7" aria-hidden /></button>
                <span aria-hidden>Decline</span>
              </span>
              <span className={label}>
                <button type="button" onClick={accept} className={`${round} bg-green-600`} aria-label="Answer">
                  {call.video ? <Video className="size-7" aria-hidden /> : <Phone className="size-7" aria-hidden />}
                </button>
                <span aria-hidden>Answer</span>
              </span>
            </div>
          ) : (
            <div className="relative flex flex-wrap justify-center gap-4">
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
              {call.video && (
                <span className={label}>
                  <button type="button" onClick={() => toggle("video")} aria-pressed={camOff} aria-label="Camera off"
                    className={`${round} ${camOff ? "bg-white text-navy" : "bg-white/20"}`}>{camOff ? <VideoOff className="size-6" aria-hidden /> : <Video className="size-6" aria-hidden />}</button>
                  <span aria-hidden>Camera</span>
                </span>
              )}
              {phase === "live" && canRecord() && recordingBy?.id !== call.user.id && (
                <span className={label}>
                  <button type="button" onClick={toggleRecording} aria-pressed={!!recordingBy} aria-label="Record call"
                    className={`${round} ${recordingBy ? "bg-white text-red-600" : "bg-white/20"}`}>{recordingBy ? <Square className="size-6" aria-hidden /> : <CircleDot className="size-6" aria-hidden />}</button>
                  <span aria-hidden>{recordingBy ? "Stop rec" : "Record"}</span>
                </span>
              )}
              {phase === "live" && canShareScreen() && (
                <span className={label}>
                  <button type="button" onClick={shareScreen} aria-pressed={sharing} aria-label="Share screen"
                    className={`${round} ${sharing ? "bg-white text-navy" : "bg-white/20"}`}>{sharing ? <ScreenShareOff className="size-6" aria-hidden /> : <ScreenShare className="size-6" aria-hidden />}</button>
                  <span aria-hidden>{sharing ? "Stop sharing" : "Share"}</span>
                </span>
              )}
              <span className={label}>
                <button type="button" onClick={() => hangUp(call.id || undefined, phase === "calling" ? "Call cancelled" : "Call ended")} className={`${round} bg-red-600`}
                  aria-label={phase === "calling" ? "Cancel call" : "Hang up"}><PhoneOff className="size-7" aria-hidden /></button>
                <span aria-hidden>{phase === "calling" ? "Cancel" : "End"}</span>
              </span>
            </div>
          )}
        </div>
      )}
    </CallContext.Provider>
  );
}
