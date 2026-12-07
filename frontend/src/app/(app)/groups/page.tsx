"use client";

import { Plus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/Providers";
import { Button, Card, Chip, EmptyState, ErrorState, Field, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { can } from "@/lib/roles";
import type { Group } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

function NewGroup({ placeId, onClose }: { placeId: string; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const g = await api<Group>("/api/groups/", { body: { gathering_place: placeId, name, description } });
      router.push(`/groups/${g.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
      setBusy(false);
    }
  }

  return (
    <Card as="section" className="mb-4">
      <form onSubmit={create} className="space-y-3">
        <Field label="Group name">{(id) => <input id={id} required maxLength={80} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Choir" />}</Field>
        <Field label="What is it about?">{(id) => <textarea id={id} rows={2} className={`${inputClass} py-3`} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
        {error && <Notice tone="warn">{error}</Notice>}
        <div className="flex gap-2">
          <Button type="submit" busy={busy} disabled={!name.trim()}>Create group</Button>
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}

export default function GroupsPage() {
  const { me } = useAuth();
  const [creating, setCreating] = useState(false);
  const [mine, setMine] = useState(false);
  const groups = useLoad<Group[]>(`groups-${mine}`, () => api(`/api/groups/${mine ? "?mine=1" : ""}`), true);

  return (
    <div>
      <PageTitle action={can(me, "events") && me?.home_gathering_place && !creating ? (
        <Button variant="ghost" onClick={() => setCreating(true)}><Plus className="size-4" aria-hidden /> New group</Button>
      ) : undefined}>Groups</PageTitle>
      {creating && me?.home_gathering_place && <NewGroup placeId={me.home_gathering_place} onClose={() => setCreating(false)} />}
      <div className="mb-4 flex gap-2" role="group" aria-label="Filter groups">
        <Chip active={!mine} onClick={() => setMine(false)}>All groups</Chip>
        <Chip active={mine} onClick={() => setMine(true)}>My groups</Chip>
      </div>
      {groups.loading && !groups.data ? <Spinner /> : groups.error ? <ErrorState error={groups.error} onRetry={groups.reload} /> : !groups.data?.length ? (
        <EmptyState icon={<Users className="size-8" />} title={mine ? "You haven't joined a group yet" : "No groups yet"}
          body={mine ? "Find one you like under All groups." : "Leaders will start groups like Choir, Football and Mission Prep."} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {groups.data.map((g) => (
            <li key={g.id}>
              <Link href={`/groups/${g.id}`} className="flex items-center gap-4 rounded-[var(--radius-card)] bg-white p-4 shadow-[0_1px_2px_rgba(10,36,99,0.06)]">
                {g.cover_image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- resized WebP from the API
                  <img src={g.cover_image} alt="" className="size-14 rounded-2xl object-cover" loading="lazy" />
                ) : (
                  <span className="grid size-14 place-items-center rounded-2xl bg-navy text-orange" aria-hidden><Users className="size-7" /></span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{g.name}</span>
                  <span className="text-sm text-slate">{g.member_count} {g.member_count === 1 ? "member" : "members"}{g.my_role ? " · Joined" : ""}{g.is_private ? " · Private" : ""}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
