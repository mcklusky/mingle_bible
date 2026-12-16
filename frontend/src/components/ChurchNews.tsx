"use client";

import { ExternalLink, Newspaper } from "lucide-react";
import Link from "next/link";

import { EmptyState, SectionTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

export type NewsItem = { title: string; date: string; summary: string; link: string; source: "Africa" | "Worldwide" };

export function useChurchNews() {
  return useLoad<NewsItem[]>("church-news", () => api<NewsItem[]>("/api/church-news/"), true);
}

const day = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** One story: headline, date, short summary; opens the full article on the Church's site. */
export function NewsRow({ item }: { item: NewsItem }) {
  return (
    <li>
      <a href={item.link} target="_blank" rel="noopener noreferrer" className="group block rounded-xl p-3 transition-colors hover:bg-mist">
        <p className="flex items-center gap-2 text-xs font-semibold text-slate">
          <span className={`rounded-full px-2 py-0.5 ${item.source === "Africa" ? "bg-orange/12 text-orange-deep" : "bg-navy/8 text-link"}`}>{item.source}</span>
          <time dateTime={item.date}>{day(item.date)}</time>
        </p>
        <p className="mt-1 font-semibold leading-snug text-ink group-hover:text-link">
          {item.title} <ExternalLink className="ml-0.5 inline size-3.5 align-baseline text-slate" aria-label="(opens the Church's site)" />
        </p>
        <p className="mt-1 line-clamp-2 text-sm text-slate">{item.summary}</p>
      </a>
    </li>
  );
}

/** Home: the latest three stories. Hidden while loading or if the feeds are down. */
export function ChurchNewsCard() {
  const { data } = useChurchNews();
  if (!data?.length) return null;
  const [featured, ...stories] = data.slice(0, 3);
  return (
    <section aria-labelledby="church-news">
      <SectionTitle id="church-news" action={<Link href="/news" className="text-sm font-semibold text-orange-deep hover:underline">See all</Link>}>Church news</SectionTitle>
      <ul className="surface-card space-y-1.5 rounded-[var(--radius-card)] p-2 sm:p-2.5">
        <li>
          <a href={featured.link} target="_blank" rel="noopener noreferrer"
            className="group block rounded-xl border border-line/70 bg-mist/60 p-4 transition-colors hover:bg-mist sm:p-5">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-slate">
              <span className="rounded-full bg-surface px-2.5 py-1 text-link ring-1 ring-line">{featured.source}</span>
              <time dateTime={featured.date}>{day(featured.date)}</time>
            </p>
            <p className="mt-3 font-display text-base font-bold leading-snug text-ink group-hover:text-link sm:text-lg">{featured.title}</p>
            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate">{featured.summary}</p>
            <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-link">
              Read article <ExternalLink className="size-4" aria-hidden />
              <span className="sr-only"> (opens the Church&apos;s site in a new tab)</span>
            </span>
          </a>
        </li>
        {stories.map((item) => <NewsRow key={item.link} item={item} />)}
      </ul>
    </section>
  );
}

export function NewsEmpty() {
  return <EmptyState icon={<Newspaper />} title="No news right now" body="We couldn't reach the Church newsroom. Please try again later." />;
}
