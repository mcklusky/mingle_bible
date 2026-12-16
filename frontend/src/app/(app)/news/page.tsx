"use client";

import { NewsEmpty, NewsRow, useChurchNews } from "@/components/ChurchNews";
import { Spinner } from "@/components/ui";

export default function NewsPage() {
  const { data, loading, stale } = useChurchNews();
  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-extrabold">Church news</h1>
        <p className="mt-1 text-sm text-slate">Official news from the Church Newsroom: Africa and worldwide.{stale && " Showing what was saved on this phone."}</p>
      </header>
      {loading && !data ? <Spinner /> : data?.length ? (
        <ul className="surface-card divide-y divide-line rounded-[var(--radius-card)] p-1.5">
          {data.map((item) => <NewsRow key={item.link} item={item} />)}
        </ul>
      ) : <NewsEmpty />}
    </div>
  );
}
