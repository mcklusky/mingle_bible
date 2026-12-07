"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

import { EmptyState, ErrorState, PageTitle, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { Notification, Page } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

import { PushToggle } from "./PushToggle";

export default function NotificationsPage() {
  const list = useLoad<Page<Notification> & { unread: number }>("notifications", () => api("/api/notifications/"));

  // Opening the page marks everything as read; unread items keep their highlight until the next visit.
  useEffect(() => {
    if (list.data?.unread) api("/api/notifications/read/", { body: { all: true } }).catch(() => {});
  }, [list.data?.unread]);

  return (
    <div className="space-y-4">
      <PageTitle>Notifications</PageTitle>
      <PushToggle />
      {list.loading && !list.data ? <Spinner /> : list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data?.results.length ? (
        <EmptyState icon={<Bell className="size-8" />} title="Nothing yet" body="Event reminders, approvals and announcements will show up here." />
      ) : (
        <ul className="space-y-2">
          {list.data.results.map((n) => {
            const body = (
              <>
                <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-orange"}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{n.title}{!n.read_at && <span className="sr-only"> (new)</span>}</span>
                  {n.body && <span className="block text-sm text-slate">{n.body}</span>}
                  <span className="text-xs text-slate">{timeAgo(n.created_at)}</span>
                </span>
              </>
            );
            const cls = "flex gap-3 rounded-[var(--radius-card)] bg-surface p-4";
            return <li key={n.id}>{n.link ? <Link href={n.link} className={cls}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
