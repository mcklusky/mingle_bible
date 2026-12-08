"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Button, Card, ErrorState, Notice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { Quiz } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Result = { score: number; passed: boolean; pass_mark: number; correct: number[] };

export default function QuizPage() {
  const { id } = useParams<{ id: string }>();
  const quiz = useLoad<Quiz>(`quiz-${id}`, () => api(`/api/quizzes/${id}/`));
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (quiz.loading && !quiz.data) return <Spinner />;
  if (quiz.error) return <ErrorState error={quiz.error} onRetry={quiz.reload} />;
  const q = quiz.data!;
  const complete = q.questions.every((_, i) => answers[i] !== undefined);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      setResult(await api<Result>(`/api/quizzes/${id}/attempt/`, { body: { answers: q.questions.map((_, i) => answers[i]) } }));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Link href={`/learn/${q.course}`} className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> Class
      </Link>
      <h1 className="font-display text-2xl font-extrabold">{q.title}</h1>
      <p className="text-slate">Pass mark {q.pass_mark}%{q.best_score !== null && ` · your best so far ${q.best_score}%`}</p>
      {result && (
        <Notice tone={result.passed ? "info" : "warn"}>
          You scored {result.score}%. {result.passed ? "Well done, you passed!" : `You need ${result.pass_mark}% to pass. Check the right answers below and try again.`}
        </Notice>
      )}
      <form onSubmit={submit} className="space-y-3">
        {q.questions.map((question, i) => (
          <Card key={question.id ?? i} as="section">
            <fieldset className="space-y-2">
              <legend className="mb-2 font-semibold">{i + 1}. {question.text}</legend>
              {question.choices.map((choice, j) => {
                const right = result && result.correct[i] === j;
                const wrongPick = result && answers[i] === j && !right;
                return (
                  <label key={j} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 ring-1 ${right ? "bg-emerald-500/10 ring-emerald-400" : wrongPick ? "bg-red-500/10 ring-red-600" : "ring-line"}`}>
                    <input type="radio" name={`q${i}`} className="size-5 accent-orange" checked={answers[i] === j} disabled={!!result}
                      onChange={() => setAnswers({ ...answers, [i]: j })} />
                    <span>{choice}{right && " ✓"}</span>
                  </label>
                );
              })}
            </fieldset>
          </Card>
        ))}
        {error && <Notice tone="warn">{error}</Notice>}
        {result ? (
          <Button type="button" full variant="ghost" onClick={() => { setResult(undefined); setAnswers({}); quiz.reload(); }}>Try again</Button>
        ) : (
          <Button type="submit" full busy={busy} disabled={!complete}>Submit answers</Button>
        )}
      </form>
    </div>
  );
}
