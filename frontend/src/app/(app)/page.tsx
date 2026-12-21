"use client";

import { MapPin, QrCode, ShieldCheck, Ticket } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { DateStub, KIND_BAND, liveLabel } from "@/components/EventCard";
import { FeaturedEvents } from "@/components/FeaturedEvents";
import { GenderNudge } from "@/components/GenderNudge";
import { InstallApp } from "@/components/InstallApp";
import { Feed } from "@/components/Feed";
import { Birthdays } from "@/components/Birthdays";
import { ChurchNewsCard } from "@/components/ChurchNews";
import { StatusBar } from "@/components/StatusBar";
import { ShareApp } from "@/components/ShareApp";
import { YsaResources } from "@/components/YsaResources";
import { PathwayCard } from "@/components/Pathway";
import { PeopleYouMayKnow } from "@/components/PeopleYouMayKnow";
import { useAuth } from "@/components/Providers";
import { Button, Chip, LinkButton, Notice, SectionTitle } from "@/components/ui";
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

  const mine = upcoming.data?.results ?? [];
  const member = me.status !== "pending";

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
    <div className="min-w-0 space-y-8">
      <header>
        <h1 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] text-ink sm:text-[2rem]">
          {t("hi")}, {me.display_name || me.first_name}
        </h1>
        <p className="mt-1 text-[15px] text-slate">{t("welcome")}</p>
      </header>
      <StatusBar />
      <InstallApp dismissable />
      <GenderNudge />

      {me.status === "pending" && (!me.approval || me.approval.decision === "applied") && (
        me.email ? (
          // Reapplied after a leader's rejection: that review stays with the leader.
          <Notice>Your membership is waiting for a leader to approve it. Meanwhile you can browse public events and read the feed.</Notice>
        ) : (
          <section className="space-y-2">
            <Notice>Confirm your email to activate your account. It takes a minute: we send you a 6-digit code.</Notice>
            <LinkButton href="/profile?add=email">Confirm my email</LinkButton>
          </section>
        )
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
      {member && <Birthdays firstName={me.display_name || me.first_name} />}

      <section aria-labelledby="next-pass">
        <SectionTitle id="next-pass">Your next pass</SectionTitle>
        {upcoming.loading && !upcoming.data ? (
          <div className="surface-card h-[132px] rounded-[var(--radius-card)] motion-safe:animate-pulse" aria-hidden />
        ) : mine[0] ? (
          <NextPass event={mine[0]} canCheckIn={member} />
        ) : (
          <EmptyPass error={upcoming.error?.message} canCheckIn={member} />
        )}
      </section>

      {hasLeaderTools(me) && <LinkButton variant="secondary" href="/leader" full className="md:hidden"><ShieldCheck className="size-5" aria-hidden /> {t("leaderTools")}</LinkButton>}

      {/* Info cards sit between posts rather than all above the feed. */}
      <HomeFeed me={me} extras={[
        <FeaturedEvents key="events" exclude={mine[0]?.id} className="lg:hidden" />,
        me.status !== "pending" && <PeopleYouMayKnow key="people" />,
        <ChurchNewsCard key="news" />,
        <YsaResources key="ysa" compact />,
        member && <PathwayCard key="pathway" />,
        <ShareApp key="share" />,
      ]} />
    </div>
    <aside className="hidden lg:sticky lg:top-24 lg:block">
      <FeaturedEvents exclude={mine[0]?.id} />
    </aside>
    </div>
  );
}

/** The signature: your next registered event as a pass, with check-in one tap away. */
function NextPass({ event, canCheckIn }: { event: Event; canCheckIn: boolean }) {
  const live = liveLabel(event.starts_at, event.ends_at);
  return (
    <div className="surface-card flex overflow-hidden rounded-[var(--radius-card)]">
      <DateStub iso={event.starts_at} className="w-[84px] sm:w-[104px]" />
      <span className="tear" aria-hidden />
      <div className="min-w-0 flex-1 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <span className={`h-1.5 w-8 rounded-full ${KIND_BAND[event.kind]}`} aria-hidden />
          {live && <span className="rounded-full bg-spark px-2.5 py-0.5 text-xs font-bold text-on-spark">{live}</span>}
        </div>
        <Link href={`/events/${event.id}`} className="mt-2 block font-display text-lg font-bold leading-snug text-ink hover:text-link sm:text-xl">{event.title}</Link>
        <p className="mt-1 text-sm text-slate">{eventWhen(event.starts_at, event.ends_at)}</p>
        <p className="mt-0.5 flex items-center gap-1 text-sm text-slate">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{event.venue_name || event.gathering_place_name}</span>
        </p>
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate tabular-nums">
            <span className="font-semibold text-ink">{event.confirmed_count}</span>
            {event.capacity ? ` of ${event.capacity}` : ""} going
          </p>
          {canCheckIn && event.my_registration === "confirmed" ? (
            <LinkButton href="/qr" variant="accent" size="sm" className="min-h-10 px-4"><QrCode className="size-4" aria-hidden /> Check in</LinkButton>
          ) : (
            <LinkButton href={`/events/${event.id}`} variant="secondary" size="sm" className="min-h-10">View details</LinkButton>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyPass({ error, canCheckIn }: { error?: string; canCheckIn: boolean }) {
  return (
    <div className="surface-card space-y-4 rounded-[var(--radius-card)] p-4 sm:p-5">
      <div className="flex items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-orange/12 text-orange-deep" aria-hidden><Ticket className="size-6" /></span>
        <div className="min-w-0">
          <p className="font-semibold text-ink">{error ? "Couldn't load your events" : "No passes yet"}</p>
          <p className="text-sm text-slate">{error ?? "Register for an event and your pass shows up here."}</p>
        </div>
      </div>
      <div className="flex gap-2 [&>*]:flex-1">
        {canCheckIn && <LinkButton href="/qr" variant="secondary" size="sm" className="min-h-11"><QrCode className="size-4" aria-hidden /> My QR</LinkButton>}
        <LinkButton href="/events" variant="accent" size="sm" className="min-h-11">Find events</LinkButton>
      </div>
    </div>
  );
}

function HomeFeed({ me, extras }: { me: Me; extras: React.ReactNode[] }) {
  const t = useT();
  // Ward and stake feeds are for approved members (community/rules.py); the API still decides.
  const member = me.membership_type === "member" && me.status !== "pending";
  type Choice = { type: Post["feed_type"]; id: string | null; label: string };
  const all: Choice[] = [{ type: "gathering_place", id: me.home_gathering_place, label: "Gathering place" }];
  if (member) all.push({ type: "ward", id: me.ward, label: "My ward" }, { type: "stake", id: me.stake, label: "My stake" });
  const feeds = all.filter((f) => f.id);
  // "?announce=ward|stake|gathering_place" comes from Leader tools: open that feed with Announcement ticked.
  const target = useSearchParams().get("announce");
  const announce = target !== null;
  const wanted = target === "stake" || target === "gathering_place" ? target : "ward";
  const [chosen, setType] = useState<Post["feed_type"]>();
  const type = chosen ?? (announce && feeds.some((f) => f.type === wanted) ? wanted : feeds[0]?.type);
  const feed = feeds.find((f) => f.type === type) ?? feeds[0];
  if (!feed) return <div className="space-y-3">{extras}</div>;

  return (
    <section aria-labelledby="feed">
      <SectionTitle id="feed">{t("feed")}</SectionTitle>
      {feeds.length > 1 && (
        <div className="mb-3 no-scrollbar flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose feed">
          {feeds.map((f) => <Chip key={f.type} active={f.type === feed.type} onClick={() => setType(f.type)}>{f.label}</Chip>)}
        </div>
      )}
      <Feed key={`${feed.type}${target}`} feedType={feed.type} feedId={feed.id!} canAnnounce={isLeader(me)} startAnnounce={announce} extra={extras} />
    </section>
  );
}
