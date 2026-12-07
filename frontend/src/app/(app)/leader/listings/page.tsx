"use client";

import { Store } from "lucide-react";
import { useState } from "react";

import { Button, Card, EmptyState, ErrorState, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

type Item = { id: string; name?: string; owner_name?: string; category?: string; description?: string; topics?: string; bio?: string };
type Queue = { businesses: Item[]; mentors: Item[] };

export default function ListingsPage() {
  const queue = useLoad<Queue>("listings-review", () => api("/api/listings/review/"));
  const [error, setError] = useState<string>();

  async function decide(kind: "business" | "mentor", id: string, approve: boolean) {
    setError(undefined);
    try {
      await api(`/api/listings/${kind}/${id}/`, { body: { approve } });
      queue.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    }
  }

  const rows = queue.data ? [
    ...queue.data.businesses.map((b) => ({ kind: "business" as const, id: b.id, title: `${b.name} · ${b.category}`, by: b.owner_name, text: b.description })),
    ...queue.data.mentors.map((m) => ({ kind: "mentor" as const, id: m.id, title: `Mentor: ${m.name}`, by: m.topics, text: m.bio })),
  ] : [];

  return (
    <div className="space-y-4">
      <PageTitle>Listings to approve</PageTitle>
      <p className="text-sm text-slate">Member businesses and mentor profiles from your gathering place. Approve only what is appropriate and genuine.</p>
      {error && <Notice tone="warn">{error}</Notice>}
      {queue.loading && !queue.data ? <Spinner /> : queue.error ? <ErrorState error={queue.error} onRetry={queue.reload} /> : !rows.length ? (
        <EmptyState icon={<Store className="size-8" />} title="All caught up" body="New business listings and mentor offers will wait here for you." />
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <Card as="li" key={r.id} className="space-y-2">
              <p className="font-semibold">{r.title}</p>
              <p className="text-sm text-slate">{r.by}</p>
              <p className="text-sm">{r.text}</p>
              <div className="flex gap-2">
                <Button onClick={() => decide(r.kind, r.id, true)}>Approve</Button>
                <Button variant="ghost" onClick={() => decide(r.kind, r.id, false)}>Decline</Button>
              </div>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
