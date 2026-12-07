"use client";

import { Sprout } from "lucide-react";
import { useState } from "react";

import { Card, EmptyState, ErrorState, Notice, PageTitle, Spinner, inputClass } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

type Newcomer = { id: string; name: string; membership_type: "member" | "friend" | ""; joined: string; wants_to_learn_more: boolean; buddy: string | null; steps_done: number; steps_total: number };
type Data = { newcomers: Newcomer[]; volunteers: { id: string; name: string }[] };

export default function NewcomersPage() {
  const data = useLoad<Data>("newcomers", () => api("/api/newcomers/"));
  const [error, setError] = useState<string>();

  async function pair(id: string, buddy: string) {
    if (!buddy) return;
    setError(undefined);
    try {
      await api(`/api/newcomers/${id}/`, { body: { buddy } });
      data.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    }
  }

  return (
    <div className="space-y-4">
      <PageTitle>Newcomers</PageTitle>
      <p className="text-sm text-slate">People who joined in the last 90 days. Pair each with a welcome buddy; the two can then message each other.</p>
      {error && <Notice tone="warn">{error}</Notice>}
      {data.data && !data.data.volunteers.length && <Notice>No one has volunteered as a buddy yet. Members can offer on their Profile page.</Notice>}
      {data.loading && !data.data ? <Spinner /> : data.error ? <ErrorState error={data.error} onRetry={data.reload} /> : !data.data!.newcomers.length ? (
        <EmptyState icon={<Sprout className="size-8" />} title="No newcomers right now" body="New members and friends who join your gathering place will show here." />
      ) : (
        <ul className="space-y-2">
          {data.data!.newcomers.map((n) => (
            <Card as="li" key={n.id} className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">{n.name}</p>
                {n.membership_type === "friend" && <span className="rounded-full bg-mist px-2 py-0.5 text-xs font-semibold">Friend</span>}
                {n.wants_to_learn_more && <span className="rounded-full bg-orange/15 px-2 py-0.5 text-xs font-semibold text-orange-deep">Wants to learn more</span>}
              </div>
              <p className="text-sm text-slate">Joined {new Date(n.joined + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} · welcome path {n.steps_done}/{n.steps_total}</p>
              <label className="block text-sm font-semibold">
                {n.buddy ? `Buddy: ${n.buddy}. Change:` : "Choose a buddy"}
                <select className={`${inputClass} mt-1`} value="" onChange={(e) => pair(n.id, e.target.value)} disabled={!data.data!.volunteers.length}>
                  <option value="">Select a volunteer…</option>
                  {data.data!.volunteers.filter((v) => v.id !== n.id).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </label>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
