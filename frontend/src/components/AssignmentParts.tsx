"use client";

import { Paperclip } from "lucide-react";
import { useState } from "react";

import { download } from "@/lib/api";
import type { RubricRow, Submission } from "@/lib/types";

/** Downloads a hand-in file with the user's login (the files are not public). */
export function HandInFile({ assignmentId, sub }: { assignmentId: string; sub: Submission }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  if (!sub.file_name) return null;
  async function open() {
    setState("busy");
    try {
      await download(`/api/assignments/${assignmentId}/submissions/${sub.id}/file/`, sub.file_name);
      setState("idle");
    } catch {
      setState("failed");
    }
  }
  return (
    <button type="button" onClick={open} disabled={state === "busy"}
      className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl bg-surface px-3 text-sm font-semibold ring-1 ring-line hover:ring-slate/40">
      <Paperclip className="size-4 shrink-0 text-orange-deep" aria-hidden />
      <span className="truncate">{state === "busy" ? "Downloading…" : state === "failed" ? "Couldn't download. Try again" : sub.file_name}</span>
    </button>
  );
}

/** The rubric as a table; with scores, shows what was given for each row. */
export function RubricTable({ rubric, scores }: { rubric: RubricRow[]; scores?: number[] | null }) {
  if (!rubric.length) return null;
  return (
    <table className="w-full text-sm">
      <caption className="mb-1 text-left font-semibold">Rubric</caption>
      <thead className="sr-only"><tr><th>Criterion</th><th>Points</th></tr></thead>
      <tbody className="divide-y divide-line">
        {rubric.map((row, i) => (
          <tr key={i}>
            <td className="py-2 pr-3">{row.criterion}</td>
            <td className="whitespace-nowrap py-2 text-right font-semibold">{scores ? `${scores[i]} / ${row.points}` : `${row.points} pts`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const FILE_ACCEPT = ".pdf,.docx,.pptx,.xlsx,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";
export const MAX_FILE_MB = 10;
