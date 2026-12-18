"use client";

import { Play } from "lucide-react";
import { useState } from "react";

import { previewRingtone, readRingtone, RINGTONES, saveRingtone, type Ringtone } from "@/components/Calls";
import { Button, Field, inputClass } from "@/components/ui";

/** Ringtone for incoming calls while the app is open, saved on this device only. */
export function RingtonePicker() {
  const [tone, setTone] = useState<Ringtone>(() => (typeof window === "undefined" ? "bells" : readRingtone()));
  return (
    <Field label="Call ringtone" hint="Plays when someone calls you while Mingle Bible is open.">
      {(id, desc) => (
        <div className="flex gap-2">
          <select id={id} aria-describedby={desc} className={inputClass} value={tone}
            onChange={(e) => { const r = e.target.value as Ringtone; setTone(r); saveRingtone(r); previewRingtone(r); }}>
            {RINGTONES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          <Button variant="ghost" onClick={() => previewRingtone(tone)} aria-label={`Play ${RINGTONES.find((r) => r.value === tone)?.label}`}>
            <Play className="size-4" aria-hidden /> Play
          </Button>
        </div>
      )}
    </Field>
  );
}
