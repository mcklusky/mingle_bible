"use client";

import { ChevronLeft, ChevronRight, Library } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect } from "react";

import { ErrorState, LinkButton, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { chapterHref, type ScriptureChapter } from "@/lib/scriptures";
import { useLoad } from "@/lib/useLoad";

export default function ChapterPage() {
  const { book, chapter } = useParams<{ book: string; chapter: string }>();
  const n = Number(chapter);
  const data = useLoad<ScriptureChapter>(`scripture-${book}-${chapter}`, () => api(`/api/scriptures/${book}/${chapter}/`));

  // A search result opens the chapter at #vN: scroll there once the verses arrive.
  useEffect(() => {
    if (data.data && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "center" });
  }, [data.data]);

  if (data.loading && !data.data) return <Spinner />;
  if (data.error) return <ErrorState error={data.error} onRetry={data.reload} />;
  if (!data.data) return null;
  const c = data.data;
  // Verses only render in the browser (after loading), so reading the #vN hash here is safe.
  const marked = Number(location.hash.replace("#v", "")) || 0;

  const nav = (
    <nav aria-label="Chapters" className="flex items-center justify-between gap-2">
      {n > 1 ? <LinkButton variant="ghost" href={chapterHref(c.book.id, n - 1)}><ChevronLeft className="size-4" aria-hidden /> Previous</LinkButton> : <span />}
      {n < c.book.chapters && <LinkButton variant="ghost" href={chapterHref(c.book.id, n + 1)}>Next <ChevronRight className="size-4" aria-hidden /></LinkButton>}
    </nav>
  );

  return (
    <article className="space-y-4">
      <Link href="/scriptures" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-link"><Library className="size-4" aria-hidden /> All scriptures</Link>
      <header>
        <p className="text-sm font-semibold text-orange-deep">{c.book.name}</p>
        <h1 className="font-display text-2xl font-extrabold">{c.title}</h1>
      </header>
      <ol className="surface-card space-y-3 rounded-2xl p-4 font-serif text-[1.05rem] leading-relaxed sm:p-6">
        {c.verses.map((v) => (
          <li key={v.number} id={`v${v.number}`} className={`scroll-mt-24 rounded-lg ${marked === v.number ? "bg-orange/10 p-2 ring-1 ring-orange/40" : ""}`}>
            <sup className="mr-1 font-sans text-xs font-bold text-orange-deep">{v.number}</sup>{v.text}
          </li>
        ))}
      </ol>
      {nav}
    </article>
  );
}
