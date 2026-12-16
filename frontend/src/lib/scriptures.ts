"use client";

import { api } from "./api";

export type ScriptureBook = { id: number; name: string; chapters: number };
export type ScriptureVolume = { slug: string; title: string; books: ScriptureBook[] };
export type ScriptureChapter = { book: ScriptureBook; chapter: number; title: string; verses: { number: number; text: string }[] };
export type ScriptureHit = { book: number; chapter: number; verse: number; reference: string; text: string };
export type SearchResult = { go: { book: number; chapter: number; verse: number | null } | null; results: ScriptureHit[] };

type PackBook = ScriptureBook & { verses: [number, number, string][] };
type Pack = { version: number; volumes: { slug: string; title: string; books: PackBook[] }[] };

// The downloaded scriptures live in Cache Storage (localStorage is too small); they hold no personal data.
const CACHE = "mb-scriptures";
const KEY = "/offline/scriptures.json";
let pack: Promise<Pack | null> | null = null;

function readPack(): Promise<Pack | null> {
  pack ??= (async () => {
    try {
      const hit = await (await caches.open(CACHE)).match(KEY);
      return hit ? ((await hit.json()) as Pack) : null;
    } catch {
      return null; // no Cache Storage (old browser, private mode): stay online-only
    }
  })();
  return pack;
}

export const isDownloaded = async () => !!(await readPack());

/** Fetch every verse once (about 2 MB) and keep it on this phone. */
export async function download() {
  const data = await api<Pack>("/api/scriptures/download/");
  await (await caches.open(CACHE)).put(KEY, new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } }));
  pack = Promise.resolve(data);
}

export async function removeDownload() {
  await caches.delete(CACHE);
  pack = Promise.resolve(null);
}

const titleOf = (p: Pack, book: PackBook, chapter: number) =>
  p.volumes.find((v) => v.books.includes(book))?.slug === "dc" ? `Section ${chapter}` : `${book.name} ${chapter}`;
const findBook = (p: Pack, id: number) => p.volumes.flatMap((v) => v.books).find((b) => b.id === id);

/* Each reader below uses the downloaded copy when there is one (no data used), otherwise the API. */

export async function getLibrary(): Promise<ScriptureVolume[]> {
  const p = await readPack();
  if (!p) return api("/api/scriptures/");
  return p.volumes.map((v) => ({ slug: v.slug, title: v.title, books: v.books.map(({ id, name, chapters }) => ({ id, name, chapters })) }));
}

export async function getChapter(bookId: number, chapter: number): Promise<ScriptureChapter> {
  const p = await readPack();
  const book = p && findBook(p, bookId);
  if (!p || !book) return api(`/api/scriptures/${bookId}/${chapter}/`);
  return {
    book: { id: book.id, name: book.name, chapters: book.chapters },
    chapter,
    title: titleOf(p, book, chapter),
    verses: book.verses.filter(([c]) => c === chapter).map(([, number, text]) => ({ number, text })),
  };
}

const ALIASES: Record<string, string> = { "d&c": "Doctrine and Covenants", dc: "Doctrine and Covenants", jsm: "Joseph Smith—Matthew", jsh: "Joseph Smith—History" };

/** Same rules as the server: a reference ("Alma 32:21") jumps there; otherwise verses containing every word. */
export async function search(q: string): Promise<SearchResult> {
  const p = await readPack();
  if (!p) return api(`/api/scriptures/search/?q=${encodeURIComponent(q)}`);
  const books = p.volumes.flatMap((v) => v.books);
  const ref = q.trim().match(/^(.+?)\s+(\d+)(?::(\d+))?$/);
  if (ref) {
    const name = (ALIASES[ref[1].toLowerCase()] ?? ref[1]).toLowerCase();
    const book = books.find((b) => b.name.toLowerCase() === name);
    const chapter = Number(ref[2]);
    if (book && chapter >= 1 && chapter <= book.chapters) return { go: { book: book.id, chapter, verse: ref[3] ? Number(ref[3]) : null }, results: [] };
  }
  const words = (q.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).slice(0, 8);
  if (q.trim().length < 3 || !words.length) return { go: null, results: [] };
  const results: ScriptureHit[] = [];
  for (const b of books) {
    for (const [c, n, t] of b.verses) {
      const low = t.toLowerCase();
      if (words.every((w) => low.includes(w))) {
        results.push({ book: b.id, chapter: c, verse: n, reference: `${b.name} ${c}:${n}`, text: t });
        if (results.length === 50) return { go: null, results };
      }
    }
  }
  return { go: null, results };
}
