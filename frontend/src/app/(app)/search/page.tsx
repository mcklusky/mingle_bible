"use client";

import { BookOpen, CalendarDays, MessageSquareText, Search, UserRound, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Avatar, EmptyState, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { eventWhen } from "@/lib/format";

type Results = {
  people: { id: string; display_name: string; photo: string | null }[];
  events: { id: string; title: string; starts_at: string }[];
  groups: { id: string; name: string; place: string; is_private: boolean }[];
  classes: { id: string; title: string }[];
  posts: { id: string; title: string; text: string; author: string }[];
};

function Section({ title, Icon, children }: { title: string; Icon: typeof Users; children: React.ReactNode }) {
  return (
    <section className="space-y-1">
      <h2 className="flex items-center gap-2 px-1 pt-2 text-sm font-semibold text-slate"><Icon className="size-4" aria-hidden /> {title}</h2>
      <ul className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card ring-1 ring-white/5">{children}</ul>
    </section>
  );
}

function Row({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <Link href={href} className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-mist">{children}</Link>
    </li>
  );
}

export default function SearchPage() {
  const params = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [res, setRes] = useState<Results | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    const term = q.trim();
    const timer = setTimeout(() => {
      router.replace(term ? `/search?q=${encodeURIComponent(term)}` : "/search", { scroll: false });
      if (term.length < 2) { setRes(null); return; }
      setBusy(true);
      api<Results>(`/api/search/?q=${encodeURIComponent(term)}`).then(setRes, () => setRes(null)).finally(() => setBusy(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [q, router]);

  const total = res ? Object.values(res).reduce((n, list) => n + list.length, 0) : 0;

  return (
    <div className="space-y-3">
      <form role="search" onSubmit={(e) => e.preventDefault()} className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate" aria-hidden />
        <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people, events, groups, posts"
          aria-label="Search Mingle Bible" enterKeyHint="search"
          className="block min-h-12 w-full rounded-full border border-line bg-surface pl-12 pr-4 text-base text-ink shadow-card placeholder:text-slate focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/25" />
      </form>

      {busy && !res ? <Spinner label="Searching" /> : q.trim().length < 2 ? (
        <p className="px-1 text-sm text-slate">Type at least two letters. You&apos;ll only see people and things you&apos;re allowed to see.</p>
      ) : res && total === 0 ? (
        <EmptyState icon={<Search className="size-8" />} title={`Nothing found for “${q.trim()}”`} body="Try a shorter word, or check the spelling." />
      ) : res && (
        <div aria-live="polite" className="space-y-2">
          {!!res.people.length && (
            <Section title="People" Icon={UserRound}>
              {res.people.map((p) => <Row key={p.id} href={`/messages/${p.id}`}><Avatar name={p.display_name} photo={p.photo} size={36} /><span className="font-semibold">{p.display_name}</span></Row>)}
            </Section>
          )}
          {!!res.events.length && (
            <Section title="Events" Icon={CalendarDays}>
              {res.events.map((e) => <Row key={e.id} href={`/events/${e.id}`}><span className="min-w-0"><span className="block truncate font-semibold">{e.title}</span><span className="block text-sm text-slate">{eventWhen(e.starts_at)}</span></span></Row>)}
            </Section>
          )}
          {!!res.groups.length && (
            <Section title="Groups" Icon={Users}>
              {res.groups.map((g) => <Row key={g.id} href={`/groups/${g.id}`}><span className="min-w-0"><span className="block truncate font-semibold">{g.name}</span><span className="block text-sm text-slate">{g.place}{g.is_private ? ", private" : ""}</span></span></Row>)}
            </Section>
          )}
          {!!res.classes.length && (
            <Section title="Classes" Icon={BookOpen}>
              {res.classes.map((c) => <Row key={c.id} href={`/learn/${c.id}`}><span className="font-semibold">{c.title}</span></Row>)}
            </Section>
          )}
          {!!res.posts.length && (
            <Section title="Posts" Icon={MessageSquareText}>
              {res.posts.map((p) => <Row key={p.id} href={`/posts/${p.id}`}><span className="min-w-0"><span className="block truncate font-semibold">{p.title || p.author}</span><span className="line-clamp-2 text-sm text-slate">{p.text}</span></span></Row>)}
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
