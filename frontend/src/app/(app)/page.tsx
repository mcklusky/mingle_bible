"use client";

import { CalendarDays } from "lucide-react";
import Link from "next/link";

import { EventCard } from "@/components/EventCard";
import { Feed } from "@/components/Feed";
import { useAuth } from "@/components/Providers";
import { LinkButton, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { hasLeaderTools, isLeader } from "@/lib/roles";
import type { CountPage, Event } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function HomePage() {
  const { me } = useAuth();
  const upcoming = useLoad<CountPage<Event>>("home-mine", () => api("/api/events/?mine=1"), true);
  if (!me) return null;

  return (
    <div className="space-y-6">
      <section>
        <h1 className="font-display text-2xl font-extrabold">Hi, {me.display_name || me.first_name}!</h1>
        <p className="text-slate">Akwaaba. Here&apos;s what&apos;s happening.</p>
      </section>

      {me.status === "pending" && !me.approval && (
        <Notice>Your membership is waiting for a leader to approve it. Meanwhile you can browse public events and read the feed.</Notice>
      )}
      {me.approval?.decision === "rejected" && (
        <Notice tone="warn">
          Your membership wasn&apos;t approved{me.approval.reason ? `: ${me.approval.reason}` : "."} Please speak to a leader at your gathering place.
        </Notice>
      )}
      {me.status === "suspended" && <Notice tone="warn">Your account can&apos;t post or register right now. Speak to a leader.</Notice>}
      {hasLeaderTools(me) && <LinkButton variant="navy" href="/leader" className="w-full">Leader tools</LinkButton>}

      <section aria-labelledby="my-events">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="my-events" className="font-display text-lg font-bold">Your upcoming events</h2>
          <Link href="/events" className="min-h-11 content-center text-sm font-semibold text-orange-deep">See all</Link>
        </div>
        {upcoming.loading && !upcoming.data ? (
          <Spinner />
        ) : upcoming.data?.results.length ? (
          <ul className="space-y-3">{upcoming.data.results.slice(0, 3).map((e) => <EventCard key={e.id} event={e} />)}</ul>
        ) : (
          <Link href="/events" className="flex items-center gap-3 rounded-[var(--radius-card)] bg-white p-4 text-slate">
            <CalendarDays className="size-6 text-orange-deep" aria-hidden />
            {upcoming.error ? upcoming.error.message : "You haven't registered for anything yet. Find an event →"}
          </Link>
        )}
      </section>

      {me.home_gathering_place && (
        <section aria-labelledby="feed">
          <h2 id="feed" className="mb-2 font-display text-lg font-bold">Gathering place</h2>
          <Feed feedType="gathering_place" feedId={me.home_gathering_place} canAnnounce={isLeader(me)} />
        </section>
      )}
    </div>
  );
}
