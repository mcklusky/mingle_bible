"use client";

import { CheckCircle2, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { StudyHelper } from "@/components/StudyHelper";
import { Button, Card, ErrorState, Notice, Spinner, StaleNotice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { Lesson } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function LessonPage() {
  const { id } = useParams<{ id: string }>();
  // Saved on the device so lessons can be read without data (PRD: materials cached for offline reading).
  const lesson = useLoad<Lesson>(`lesson-${id}`, () => api(`/api/lessons/${id}/`), true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (lesson.loading && !lesson.data) return <Spinner />;
  if (lesson.error) return <ErrorState error={lesson.error} onRetry={lesson.reload} />;
  const l = lesson.data!;

  async function markDone() {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/lessons/${id}/done/`, { method: "POST" });
      lesson.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="space-y-4">
      <Link href={`/learn/${l.course}`} className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> Class
      </Link>
      <StaleNotice show={lesson.stale} />
      <Card className="space-y-3">
        <h1 className="font-display text-2xl font-extrabold">{l.title}</h1>
        {l.scriptures && <p className="font-semibold text-orange-deep">{l.scriptures}</p>}
        <div className="whitespace-pre-line leading-relaxed text-ink">{l.content || "No lesson notes yet."}</div>
      </Card>
      {l.done ? (
        <Notice><CheckCircle2 className="mr-1 inline size-4" aria-hidden /> You&apos;ve read this lesson.</Notice>
      ) : (
        <Button full busy={busy} onClick={markDone}>Mark as read</Button>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
      <StudyHelper lessonId={l.id} />
    </article>
  );
}
