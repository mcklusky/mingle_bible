"use client";

import { BookOpen, ChevronLeft, ChevronRight, CloudDownload, Library, Search, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { Button, Card, ErrorState, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { ApiError } from "@/lib/api";
import {
  download, getChapter, getLibrary, isDownloaded, removeDownload, search,
  type ScriptureBook, type ScriptureChapter, type ScriptureHit, type ScriptureVolume,
} from "@/lib/scriptures";
import { useLoad } from "@/lib/useLoad";

/**
 * Library and reader on one page. Moving between chapters only changes ?book=&chapter= with
 * history.pushState, so nothing is fetched from the server once the scriptures are downloaded.
 */
function go(book: number | null, chapter?: number, verse?: number | null) {
  const url = book ? `/scriptures?book=${book}&chapter=${chapter ?? 1}${verse ? `#v${verse}` : ""}` : "/scriptures";
  window.history.pushState(null, "", url);
  if (!verse) window.scrollTo(0, 0);
}

export default function ScripturesPage() {
  return <Suspense fallback={<Spinner />}><Scriptures /></Suspense>;
}

function Scriptures() {
  const params = useSearchParams();
  const book = Number(params.get("book")) || 0;
  const chapter = Number(params.get("chapter")) || 1;
  const [saved, setSaved] = useState<boolean | null>(null);
  // Reload the readers when the download state changes, so they switch to the copy on the phone.
  const source = saved ? "phone" : "web";

  useEffect(() => { isDownloaded().then(setSaved); }, []);

  return book
    ? <Reader key={`${book}-${chapter}-${source}`} book={book} chapter={chapter} />
    : <LibraryView source={source} saved={saved} setSaved={setSaved} />;
}

function DownloadCard({ saved, setSaved }: { saved: boolean | null; setSaved: (v: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (saved === null) return null;

  async function run(action: () => Promise<void>, next: boolean) {
    setBusy(true);
    setError("");
    try {
      await action();
      setSaved(next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't save the scriptures on this phone. Check your space and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section" className="space-y-2">
      {saved ? (
        <>
          <Notice>Saved on this phone. Reading and search work without internet and use no data.</Notice>
          <Button variant="quiet" size="sm" busy={busy} onClick={() => run(removeDownload, false)}><Trash2 className="size-4" aria-hidden /> Remove from this phone</Button>
        </>
      ) : (
        <>
          <p className="text-sm text-slate">Download the scriptures once (about 2 MB) to read and search them without internet.</p>
          <Button variant="navy" full busy={busy} onClick={() => run(download, true)}><CloudDownload className="size-5" aria-hidden /> Download for offline</Button>
        </>
      )}
      {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
    </Card>
  );
}

function LibraryView({ source, saved, setSaved }: { source: string; saved: boolean | null; setSaved: (v: boolean) => void }) {
  const library = useLoad<ScriptureVolume[]>(saved === null ? null : `scripture-library-${source}`, getLibrary, true);
  const [open, setOpen] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ScriptureHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function find(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await search(q);
      if (r.go) go(r.go.book, r.go.chapter, r.go.verse);
      else setHits(r.results);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Search failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const row = "flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-left font-medium hover:bg-mist";
  const bookRow = (b: ScriptureBook) => (
    <li key={b.id}>
      {b.chapters === 1 ? (
        <button type="button" className={row} onClick={() => go(b.id, 1)}>{b.name}</button>
      ) : (
        <>
          <button type="button" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)} className={row}>
            {b.name} <span className="text-sm text-slate">{b.chapters}</span>
          </button>
          {open === b.id && (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5 px-3 pb-3 pt-1">
              {Array.from({ length: b.chapters }, (_, i) => (
                <button key={i} type="button" onClick={() => go(b.id, i + 1)} aria-label={`${b.name} ${i + 1}`}
                  className="grid min-h-11 place-items-center rounded-lg bg-mist text-sm font-semibold tabular-nums hover:bg-navy hover:text-white">
                  {i + 1}
                </button>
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
      <DownloadCard saved={saved} setSaved={setSaved} />

      <form onSubmit={find} role="search" className="flex gap-2">
        <label htmlFor="scripture-q" className="sr-only">Search the scriptures</label>
        <input id="scripture-q" type="search" className={inputClass} placeholder="Search words, or go to John 3:16" value={q}
          onChange={(e) => { setQ(e.target.value); if (!e.target.value) setHits(null); }} />
        <Button type="submit" busy={busy} disabled={q.trim().length < 3} aria-label="Search"><Search className="size-5" aria-hidden /></Button>
      </form>
      {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}

      {hits && (
        <Card as="section" className="space-y-1">
          <h2 className="font-display font-bold">
            {hits.length === 0 ? "No verses found" : hits.length === 1 ? "1 verse found" : `${hits.length === 50 ? "First 50" : hits.length} verses found`}
          </h2>
          <ul className="divide-y divide-line">
            {hits.map((h) => (
              <li key={`${h.book}-${h.chapter}-${h.verse}`}>
                <button type="button" onClick={() => go(h.book, h.chapter, h.verse)} className="block w-full py-3 text-left hover:text-navy">
                  <span className="block text-sm font-semibold text-orange-deep">{h.reference}</span>
                  <span className="line-clamp-2 text-sm">{h.text}</span>
                </button>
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
            <ul className="pb-1">{v.books.map(bookRow)}</ul>
          </details>
        </Card>
      ))}
    </div>
  );
}

function Reader({ book, chapter }: { book: number; chapter: number }) {
  const data = useLoad<ScriptureChapter>(`scripture-${book}-${chapter}`, () => getChapter(book, chapter));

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

  return (
    <article className="space-y-4">
      <button type="button" onClick={() => go(null)} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-link">
        <Library className="size-4" aria-hidden /> All scriptures
      </button>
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
      <nav aria-label="Chapters" className="flex items-center justify-between gap-2">
        {chapter > 1 ? <Button variant="ghost" onClick={() => go(book, chapter - 1)}><ChevronLeft className="size-4" aria-hidden /> Previous</Button> : <span />}
        {chapter < c.book.chapters && <Button variant="ghost" onClick={() => go(book, chapter + 1)}>Next <ChevronRight className="size-4" aria-hidden /></Button>}
      </nav>
    </article>
  );
}
