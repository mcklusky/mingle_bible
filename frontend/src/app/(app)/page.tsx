"use client";

import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { EventRow } from "@/components/EventCard";
import { FeaturedEvents, QuickCheckIn } from "@/components/FeaturedEvents";
import { Feed } from "@/components/Feed";
import { Birthdays } from "@/components/Birthdays";
import { PathwayCard } from "@/components/Pathway";
import { PeopleYouMayKnow } from "@/components/PeopleYouMayKnow";
import { useAuth } from "@/components/Providers";
import { Button, Chip, LinkButton, Notice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { eventWhen } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { hasLeaderTools, isLeader } from "@/lib/roles";
import type { CountPage, Event, Me, Post } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function HomePage() {
  const { me, reloadMe } = useAuth();
  const t = useT();
  const upcoming = useLoad<CountPage<Event>>("home-mine", () => api("/api/events/?mine=1"), true);
  const [reapplying, setReapplying] = useState(false);
  const [reapplyError, setReapplyError] = useState("");
  if (!me) return null;

  async function reapply() {
    setReapplying(true);
    setReapplyError("");
    try {
      await api("/api/me/reapply/", { method: "POST" });
      await reloadMe();
    } catch (error) {
      setReapplyError(error instanceof ApiError ? error.message : "Couldn't send your application. Try again.");
    } finally {
      setReapplying(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="border-b border-line pb-6">
        <p className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-orange">Mingle Bible · Ghana</p>
        <h1 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-3xl">{t("hi")}, {me.display_name || me.first_name}!</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate sm:text-base">{t("welcome")}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <LinkButton href="/events" className="min-h-11 px-4"><CalendarDays className="size-4" aria-hidden /> Explore events</LinkButton>
          <LinkButton href="/groups" variant="ghost" className="min-h-11 px-4">Find your people</LinkButton>
        </div>
      </section>

      {me.status === "pending" && (!me.approval || me.approval.decision === "applied") && (
        <Notice>Your membership is waiting for a leader to approve it. Meanwhile you can browse public events and read the feed.</Notice>
      )}
      {me.approval?.decision === "rejected" && (
        <section className="space-y-2">
          <Notice tone="warn">
            Your membership wasn&apos;t approved{me.approval.reason ? `: ${me.approval.reason}` : "."} You can speak to a leader or ask them to review your application again.
          </Notice>
          <Button busy={reapplying} onClick={reapply}>Ask leaders to review again</Button>
          {reapplyError && <Notice tone="warn">{reapplyError}</Notice>}
        </section>
      )}
      {me.status === "suspended" && (
        <Notice tone="warn">
          Your account can&apos;t post or register {me.suspended_until ? `until ${eventWhen(me.suspended_until)}` : "right now"}. Speak to a leader.
        </Notice>
      )}
      {me.status !== "pending" && <Birthdays firstName={me.display_name || me.first_name} />}
      <FeaturedEvents />
      {me.status !== "pending" && <QuickCheckIn />}
      {me.status !== "pending" && <PathwayCard />}
      {hasLeaderTools(me) && <LinkButton variant="navy" href="/leader" className="w-full md:hidden">{t("leaderTools")}</LinkButton>}

      <div className="space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-7 lg:space-y-0">
      <section aria-labelledby="my-events" className="border-t border-line pt-4 lg:sticky lg:top-24 lg:order-2 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="my-events" className="font-display text-lg font-bold">{t("upcoming")}</h2>
          <Link href="/events" className="min-h-11 content-center text-sm font-semibold text-orange-deep">{t("seeAll")}</Link>
        </div>
        {upcoming.loading && !upcoming.data ? (
          <Spinner />
        ) : upcoming.data?.results.length ? (
          <ul className="space-y-2.5">{upcoming.data.results.slice(0, 3).map((e) => <EventRow key={e.id} event={e} />)}</ul>
        ) : (
          <Link href="/events" className="flex items-center gap-3 rounded-[var(--radius-card)] bg-surface p-4 text-slate">
            <CalendarDays className="size-6 text-orange-deep" aria-hidden />
            {upcoming.error ? upcoming.error.message : "You haven't registered for anything yet. Find an event →"}
          </Link>
        )}
      </section>

      <HomeFeed me={me} />
      </div>
    </div>
  );
}

function HomeFeed({ me }: { me: Me }) {
  const t = useT();
  // Ward and stake feeds are for approved members (community/rules.py); the API still decides.
  const member = me.membership_type === "member" && me.status !== "pending";
  type Choice = { type: Post["feed_type"]; id: string | null; label: string };
  const all: Choice[] = [{ type: "gathering_place", id: me.home_gathering_place, label: "Gathering place" }];
  if (member) all.push({ type: "ward", id: me.ward, label: "My ward" }, { type: "stake", id: me.stake, label: "My stake" });
  const feeds = all.filter((f) => f.id);
  const [type, setType] = useState(feeds[0]?.type);
  const feed = feeds.find((f) => f.type === type) ?? feeds[0];
  if (!feed) return null;

  return (
    <section aria-labelledby="feed">
      <h2 id="feed" className="mb-2 font-display text-lg font-bold">{t("feed")}</h2>
      {feeds.length > 1 && (
        <div className="mb-3 no-scrollbar flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose feed">
          {feeds.map((f) => <Chip key={f.type} active={f.type === feed.type} onClick={() => setType(f.type)}>{f.label}</Chip>)}
        </div>
      )}
      <Feed key={feed.type} feedType={feed.type} feedId={feed.id!} canAnnounce={isLeader(me)} extra={me.status !== "pending" && <PeopleYouMayKnow />} />
    </section>
  );
}
