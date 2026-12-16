export type ScriptureBook = { id: number; name: string; chapters: number };
export type ScriptureVolume = { slug: string; title: string; books: ScriptureBook[] };
export type ScriptureChapter = { book: ScriptureBook; chapter: number; title: string; verses: { number: number; text: string }[] };
export type ScriptureHit = { book: number; chapter: number; verse: number; reference: string; text: string };

export const chapterHref = (book: number, chapter: number, verse?: number | null) =>
  `/scriptures/${book}/${chapter}${verse ? `#v${verse}` : ""}`;
