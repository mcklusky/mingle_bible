"use client";

import { Play } from "lucide-react";
import { useId, useState } from "react";

import {
  MESSAGE_TONES, playMessageTone, previewRingback, previewRingtone, readGroupRingtone, readMessageTone, readNotifyTone,
  readPostTone, readReelTone, readRequestTone, readRingback, readRingtone, readStatusTone, RINGBACKS, RINGTONES,
  saveGroupRingtone, saveMessageTone, saveNotifyTone, savePostTone, saveReelTone, saveRequestTone, saveRingback,
  saveRingtone, saveStatusTone,
} from "@/components/Calls";

function ToneSelect<K extends string>({ label, hint, options, read, save, preview, fallback }: {
  label: string; hint: string; options: { value: K; label: string }[]; fallback: K;
  read: () => K; save: (k: K) => void; preview: (k: K) => void;
}) {
  const [tone, setTone] = useState<K>(() => (typeof window === "undefined" ? fallback : read()));
  const id = useId();
  return (
    <div className="flex items-center gap-2 px-3 py-2">
      <label htmlFor={id} className="min-w-0 flex-1 text-sm" title={hint}>
        <span className="block font-semibold">{label}</span>
        <span id={`${id}-hint`} className="sr-only">{hint}</span>
      </label>
      <select id={id} aria-describedby={`${id}-hint`} value={tone}
        className="min-h-10 w-32 shrink-0 rounded-lg border border-line bg-surface px-2 text-sm text-ink focus:border-link focus:outline-none focus:ring-3 focus:ring-orange/25"
        onChange={(e) => { const k = e.target.value as K; setTone(k); save(k); preview(k); }}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <button type="button" onClick={() => preview(tone)} aria-label={`Play ${label.toLowerCase()}: ${options.find((o) => o.value === tone)?.label}`}
        className="grid size-10 shrink-0 place-items-center rounded-lg text-slate ring-1 ring-line hover:bg-mist hover:text-ink">
        <Play className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/** Call and alert sounds, saved on this device only. Compact rows: name, choice, play. */
export function RingtonePicker() {
  return (
    <div className="divide-y divide-line">
      <p className="px-3 py-2 text-[13px] text-slate">Sounds play while Mingle Bible is open. Saved on this phone only.</p>
      <ToneSelect label="Call ringtone" hint="Plays when someone calls you while Mingle Bible is open." options={RINGTONES}
        fallback="bells" read={readRingtone} save={saveRingtone} preview={previewRingtone} />
      <ToneSelect label="Group call ringtone" hint="Plays when someone starts a call in one of your groups while Mingle Bible is open."
        options={RINGTONES} fallback="chime" read={readGroupRingtone} save={saveGroupRingtone} preview={previewRingtone} />
      <ToneSelect label="Message sound" hint="Plays when a new message arrives while Mingle Bible is open."
        options={MESSAGE_TONES} fallback="ding" read={readMessageTone} save={saveMessageTone} preview={playMessageTone} />
      <ToneSelect label="Notification sound" hint="Plays for new notifications (events, announcements, comments) while Mingle Bible is open."
        options={MESSAGE_TONES} fallback="chirp" read={readNotifyTone} save={saveNotifyTone} preview={playMessageTone} />
      <ToneSelect label="Connection request sound" hint="Plays when someone asks to connect with you while Mingle Bible is open."
        options={MESSAGE_TONES} fallback="pop" read={readRequestTone} save={saveRequestTone} preview={playMessageTone} />
      <ToneSelect label="Reel likes and comments sound" hint="Plays when someone likes or comments on your reel while Mingle Bible is open."
        options={MESSAGE_TONES} fallback="sparkle" read={readReelTone} save={saveReelTone} preview={playMessageTone} />
      <ToneSelect label="Status comments sound" hint="Plays when someone comments on your status while Mingle Bible is open."
        options={MESSAGE_TONES} fallback="pop" read={readStatusTone} save={saveStatusTone} preview={playMessageTone} />
      <ToneSelect label="Post likes and comments sound" hint="Plays when someone likes or comments on your post while Mingle Bible is open."
        options={MESSAGE_TONES} fallback="ding" read={readPostTone} save={savePostTone} preview={playMessageTone} />
      <ToneSelect label="Calling sound" hint="What you hear while the other phone rings." options={RINGBACKS}
        fallback="double" read={readRingback} save={saveRingback} preview={previewRingback} />
    </div>
  );
}
