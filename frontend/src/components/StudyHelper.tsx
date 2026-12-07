"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";

import { Button, Card, Chip, Field, inputClass, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

type Mode = "explain" | "questions" | "quiz" | "ask";
const MODES: { key: Mode; label: string }[] = [
  { key: "explain", label: "Explain it" },
  { key: "questions", label: "Discussion questions" },
  { key: "quiz", label: "Quiz me" },
  { key: "ask", label: "Ask a question" },
];

/** AI study helper. Hidden entirely until the server has a key; with `lessonId` the lesson text is the context. */
export function StudyHelper({ lessonId }: { lessonId?: string }) {
  const status = useLoad<{ enabled: boolean; remaining: number; limit: number }>("study-helper", () => api("/api/study-helper/"));
  const [mode, setMode] = useState<Mode>("explain");
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<string>();
  const [left, setLeft] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (!status.data?.enabled) return null;
  const remaining = left ?? status.data.remaining;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ answer: string; remaining: number }>("/api/study-helper/", { method: "POST", body: { mode, text, lesson: lessonId } });
      setAnswer(r.answer);
      setLeft(r.remaining);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section" aria-labelledby="study-helper" className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="grid size-9 place-items-center rounded-xl bg-navy text-white gloss-navy" aria-hidden><Sparkles className="size-4.5" /></span>
        <h2 id="study-helper" className="font-display text-lg font-bold">Study helper</h2>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="What should the helper do?">
          {MODES.map((m) => <Chip key={m.key} active={mode === m.key} onClick={() => setMode(m.key)}>{m.label}</Chip>)}
        </div>
        <Field label={lessonId ? "Anything specific? (optional)" : "Verse, topic or question"}
          hint={lessonId ? "Leave blank to use this lesson." : "For example: Alma 32:21, or “What does it mean to endure to the end?”"}>
          {(id, describedBy) => (
            <textarea id={id} aria-describedby={describedBy} rows={3} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)}
              className={inputClass} required={!lessonId} />
          )}
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate">{remaining} of {status.data.limit} left today</p>
          <Button type="submit" busy={busy} disabled={!remaining}>Ask</Button>
        </div>
      </form>
      {error && <Notice tone="warn">{error}</Notice>}
      {answer && (
        <div aria-live="polite" className="space-y-2 rounded-2xl bg-mist p-4">
          <p className="whitespace-pre-line leading-relaxed">{answer}</p>
          <p className="text-xs text-slate">AI answers can be wrong. Check the scriptures, and talk to your leaders about doctrine.</p>
        </div>
      )}
    </Card>
  );
}
