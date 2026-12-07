"use client";

import { HeartHandshake } from "lucide-react";
import { useState } from "react";

import { Button, Card, EmptyState, ErrorState, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

type Pending = { id: string; name: string; date: string; hours: string; description: string; event_title: string | null };

export default function ServiceReviewPage() {
  const list = useLoad<Pending[]>("hours-review", () => api("/api/service-hours/review/"));
  const [error, setError] = useState<string>();

  async function decide(id: string, approve: boolean) {
    setError(undefined);
    try {
      await api(`/api/service-hours/${id}/`, { body: { approve } });
      list.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    }
  }

  return (
    <div className="space-y-4">
      <PageTitle>Service hours to approve</PageTitle>
      {error && <Notice tone="warn">{error}</Notice>}
      {list.loading && !list.data ? <Spinner /> : list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data!.length ? (
        <EmptyState icon={<HeartHandshake className="size-8" />} title="All caught up" body="Service hours people log will wait here for you." />
      ) : (
        <ul className="space-y-2">
          {list.data!.map((h) => (
            <Card as="li" key={h.id} className="space-y-2">
              <p><strong>{h.name}</strong> · {Number(h.hours)} h on {new Date(h.date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</p>
              <p className="text-sm text-slate">{h.event_title ? `${h.event_title}: ` : ""}{h.description}</p>
              <div className="flex gap-2">
                <Button onClick={() => decide(h.id, true)}>Approve</Button>
                <Button variant="ghost" onClick={() => decide(h.id, false)}>Decline</Button>
              </div>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
