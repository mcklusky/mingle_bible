"use client";

import { BarChart3, CalendarPlus, ChevronRight, HeartHandshake, ShieldCheck, Sprout, Store, UserCheck } from "lucide-react";
import Link from "next/link";

import { useAuth } from "@/components/Providers";
import { EmptyState, ErrorState, LinkButton, PageTitle, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { eventWhen } from "@/lib/format";
import { can } from "@/lib/roles";
import type { ManagedEvent, ModQueue, PendingMember } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

function Tile({ href, icon, title, count }: { href: string; icon: React.ReactNode; title: string; count?: number }) {
  return (
    <Link href={href} className="flex min-h-16 items-center gap-3 rounded-[var(--radius-card)] bg-white p-4 shadow-[0_1px_2px_rgba(10,36,99,0.06)]">
      <span className="grid size-10 place-items-center rounded-2xl bg-navy text-orange" aria-hidden>{icon}</span>
      <span className="flex-1 font-semibold">{title}</span>
      {!!count && <span className="rounded-full bg-orange px-2.5 py-0.5 text-sm font-bold text-navy">{count}<span className="sr-only"> waiting</span></span>}
      <ChevronRight className="size-5 text-slate" aria-hidden />
    </Link>
  );
}

export default function LeaderPage() {
  const { me } = useAuth();
  const approvals = useLoad<PendingMember[]>(can(me, "approve") ? "approvals" : null, () => api("/api/approvals/"));
  const wardChanges = useLoad<{ id: string }[]>(can(me, "approve") ? "ward-changes" : null, () => api("/api/ward-changes/"));
  const conversions = useLoad<{ id: string }[]>(can(me, "approve") ? "member-conversions" : null, () => api("/api/member-conversions/"));
  const queue = useLoad<ModQueue>(can(me, "moderate") ? "mod-queue" : null, () => api("/api/moderation/queue/"));
  const hours = useLoad<unknown[]>(can(me, "events") ? "hours-review" : null, () => api("/api/service-hours/review/"));
  const listings = useLoad<{ businesses: unknown[]; mentors: unknown[] }>(can(me, "events") ? "listings-review" : null, () => api("/api/listings/review/"));
  const events = useLoad<ManagedEvent[]>(can(me, "events") ? "managed-events" : null, () => api("/api/reports/events/"));
  const approvalCount = approvals.data && wardChanges.data && conversions.data
    ? approvals.data.length + wardChanges.data.length + conversions.data.length
    : undefined;

  return (
    <div className="space-y-5">
      <PageTitle>Leader tools</PageTitle>
      <div className="space-y-2">
        {can(me, "approve") && <Tile href="/leader/approvals" icon={<UserCheck className="size-5" />} title="Membership requests to review" count={approvalCount} />}
        {can(me, "moderate") && (
          <Tile href="/leader/moderation" icon={<ShieldCheck className="size-5" />} title="Reports and posts to review"
            count={queue.data ? queue.data.reports.length + queue.data.pending_posts.length : undefined} />
        )}
        {can(me, "events") && <Tile href="/leader/service" icon={<HeartHandshake className="size-5" />} title="Service hours to approve" count={hours.data?.length} />}
        {can(me, "events") && <Tile href="/leader/analytics" icon={<BarChart3 className="size-5" />} title="Analytics" />}
        {can(me, "events") && <Tile href="/leader/newcomers" icon={<Sprout className="size-5" />} title="Newcomers and buddies" />}
        {can(me, "events") && <Tile href="/leader/listings" icon={<Store className="size-5" />} title="Businesses and mentors to approve" count={listings.data ? listings.data.businesses.length + listings.data.mentors.length : undefined} />}
      </div>

      {can(me, "events") && (
        <section aria-labelledby="my-events" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="my-events" className="font-display text-lg font-bold">Events you run</h2>
            <LinkButton href="/leader/events/new"><CalendarPlus className="size-4" aria-hidden /> New event</LinkButton>
          </div>
          {events.loading && !events.data ? <Spinner /> : events.error ? <ErrorState error={events.error} onRetry={events.reload} /> : !events.data?.length ? (
            <EmptyState icon={<CalendarPlus className="size-8" />} title="No events yet" body="Create one and it will show here with its numbers." />
          ) : (
            <ul className="space-y-3">
              {events.data.map((e) => (
                <li key={e.id}>
                  <Link href={`/leader/events/${e.id}`} className="block rounded-[var(--radius-card)] bg-white p-4 shadow-[0_1px_2px_rgba(10,36,99,0.06)]">
                    <span className="block font-semibold">{e.title}{e.status !== "published" && <span className="ml-2 text-sm font-normal text-slate">({e.status})</span>}</span>
                    <span className="block text-sm text-slate">{eventWhen(e.starts_at)}</span>
                    <span className="block text-sm text-slate">{e.confirmed} registered · {e.checked_in} checked in</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
