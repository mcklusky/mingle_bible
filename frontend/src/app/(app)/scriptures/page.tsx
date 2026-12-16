"use client";

import { BookOpen, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Card, ErrorState, inputClass, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { chapterHref, type ScriptureBook, type ScriptureHit, type ScriptureVolume } from "@/lib/scriptures";
import { useLoad } from "@/lib/useLoad";

export default function ScripturesPage() {
  const router = useRouter();
  const library = useLoad<ScriptureVolume[]>("scripture-library", () => api("/api/scriptures/"));
  const [open, setOpen] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ScriptureHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ go: { book: number; chapter: number; verse: number | null } | null; results: ScriptureHit[] }>(
        `/api/scriptures/search/?q=${encodeURIComponent(q)}`,
      );
      if (r.go) router.push(chapterHref(r.go.book, r.go.chapter, r.go.verse));
      else setHits(r.results);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Search failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const book = (b: ScriptureBook) => (
    <li key={b.id}>
      {b.chapters === 1 ? (
        <Link href={chapterHref(b.id, 1)} className="flex min-h-11 items-center rounded-xl px-3 font-medium hover:bg-mist">{b.name}</Link>
      ) : (
        <>
          <button type="button" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)}
            className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-left font-medium hover:bg-mist">
            {b.name} <span className="text-sm text-slate">{b.chapters}</span>
          </button>
          {open === b.id && (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5 px-3 pb-3 pt-1">
              {Array.from({ length: b.chapters }, (_, i) => (
                <Link key={i} href={chapterHref(b.id, i + 1)}
                  className="grid min-h-11 place-items-center rounded-lg bg-mist text-sm font-semibold tabular-nums hover:bg-navy hover:text-white">
                  {i + 1}
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </li>
  );

  return (
    <div className="space-y-4">
      <PageTitle subtitle="The Holy Bible (King James Version), Book of Mormon, Doctrine and Covenants and Pearl of Great Price">
        Scriptures
      </PageTitle>

      <form onSubmit={search} role="search" className="flex gap-2">
        <label htmlFor="scripture-q" className="sr-only">Search the scriptures</label>
        <input id="scripture-q" type="search" className={inputClass} placeholder="Search words, or go to John 3:16" value={q}
          onChange={(e) => { setQ(e.target.value); if (!e.target.value) setHits(null); }} />
        <Button type="submit" busy={busy} disabled={q.trim().length < 3} aria-label="Search"><Search className="size-5" aria-hidden /></Button>
      </form>
      {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}

      {hits && (
        <Card as="section" className="space-y-1">
          <h2 className="font-display font-bold">{hits.length === 0 ? "No verses found" : hits.length === 1 ? "1 verse found" : `${hits.length === 50 ? "First 50" : hits.length} verses found`}</h2>
          <ul className="divide-y divide-line">
            {hits.map((h) => (
              <li key={`${h.book}-${h.chapter}-${h.verse}`}>
                <Link href={chapterHref(h.book, h.chapter, h.verse)} className="block py-3 hover:text-navy">
                  <span className="block text-sm font-semibold text-orange-deep">{h.reference}</span>
                  <span className="line-clamp-2 text-sm">{h.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {library.loading && !library.data && <Spinner />}
      {library.error && <ErrorState error={library.error} onRetry={library.reload} />}
      {library.data?.map((v) => (
        <Card as="section" key={v.slug} className="!p-2">
          <details open={v.slug === "bom"}>
            <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-3 font-display text-lg font-bold">
              <BookOpen className="size-5 text-orange-deep" aria-hidden /> {v.title}
            </summary>
            <ul className="pb-1">{v.books.map(book)}</ul>
          </details>
        </Card>
      ))}
    </div>
  );
}
