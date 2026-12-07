"use client";

import { BookOpenText } from "lucide-react";
import { useState } from "react";

import { EventCard } from "@/components/EventCard";
import { PostCard, TOPIC_LABEL } from "@/components/Feed";
import { useAuth } from "@/components/Providers";
import { StudyHelper } from "@/components/StudyHelper";
import { Button, Card, EmptyState, ErrorState, Field, inputClass, Notice, PageTitle, Spinner, StaleNotice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { can } from "@/lib/roles";
import type { CountPage, Event, Page, Post } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Topic = keyof typeof TOPIC_LABEL;
const TABS: Topic[] = ["study", "devotional", "spotlight"];
const NEW_LABEL: Record<Topic, string> = { study: "Start this week's study thread", devotional: "Share a devotional thought", spotlight: "Write a member spotlight" };
const BLURB: Record<Topic, string> = {
  study: "This week's Come Follow Me reading. Share what stood out to you in the comments.",
  devotional: "Short spiritual thoughts from your leaders, and devotionals coming up.",
  spotlight: "Getting to know the YSAs around you.",
};

function Composer({ topic, onPosted }: { topic: Topic; onPosted: () => void }) {
  const { me } = useAuth();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: "", text: "" });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (!me?.home_gathering_place) return null;

  async function post(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api("/api/posts/", { body: { ...f, topic, feed_type: "gathering_place", feed_id: me!.home_gathering_place } });
      setF({ title: "", text: "" });
      setOpen(false);
      onPosted();
    } catch (err) {
      setError(err instanceof ApiError ? err.field("title") ?? err.message : "Couldn't post.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <Button variant="ghost" onClick={() => setOpen(true)}>{NEW_LABEL[topic]}</Button>;
  return (
    <Card as="section">
      <form onSubmit={post} className="space-y-3">
        <Field label="Title" hint={topic === "study" ? "e.g. Dec 8–14: Ether 6–11" : topic === "spotlight" ? "e.g. Meet Kofi from Osu ward" : undefined}>
          {(id) => <input id={id} required maxLength={120} className={inputClass} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}
        </Field>
        <Field label={topic === "study" ? "Questions to discuss" : "Text"}>
          {(id) => <textarea id={id} required rows={5} maxLength={2000} className={inputClass} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />}
        </Field>
        {error && <Notice tone="warn">{error}</Notice>}
        <div className="flex gap-2">
          <Button type="submit" busy={busy}>Post to my gathering place</Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}

export default function StudyPage() {
  const { me } = useAuth();
  const [topic, setTopic] = useState<Topic>("study");
  const posts = useLoad<Page<Post>>(`topic:${topic}`, () => api(`/api/posts/topic/?topic=${topic}`), true);
  const devotionals = useLoad<CountPage<Event>>(topic === "devotional" ? "devotional-events" : null, () => api("/api/events/?kind=devotional"));

  return (
    <div className="space-y-4">
      <PageTitle>Study and devotionals</PageTitle>
      <div role="tablist" className="grid grid-cols-3 rounded-full bg-mist p-1">
        {TABS.map((k) => (
          <button key={k} role="tab" type="button" aria-selected={topic === k} onClick={() => setTopic(k)}
            className={`min-h-11 rounded-full px-2 text-sm font-semibold ${topic === k ? "bg-navy text-white gloss-navy" : "text-slate"}`}>
            {k === "study" ? "Come Follow Me" : k === "devotional" ? "Devotionals" : "Spotlights"}
          </button>
        ))}
      </div>
      <p className="text-slate">{BLURB[topic]}</p>
      {topic === "study" && <StudyHelper />}
      {can(me, "events") && <Composer key={topic} topic={topic} onPosted={posts.reload} />}
      {topic === "devotional" && !!devotionals.data?.results.length && (
        <ul className="space-y-2">{devotionals.data.results.slice(0, 3).map((e) => <EventCard key={e.id} event={e} />)}</ul>
      )}
      <StaleNotice show={posts.stale} />
      {posts.loading && !posts.data ? <Spinner /> : posts.error && !posts.data ? <ErrorState error={posts.error} onRetry={posts.reload} /> : !posts.data!.results.length ? (
        <EmptyState icon={<BookOpenText className="size-8" />} title="Nothing here yet" body="Your leaders will post here. Check back soon." />
      ) : (
        <ul className="space-y-3">{posts.data!.results.map((p) => <PostCard key={p.id} post={p} onRemoved={posts.reload} />)}</ul>
      )}
    </div>
  );
}
