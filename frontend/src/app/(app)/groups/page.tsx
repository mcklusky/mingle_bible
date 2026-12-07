"use client";

import { Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Chip, EmptyState, ErrorState, PageTitle, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import type { Group } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function GroupsPage() {
  const [mine, setMine] = useState(false);
  const groups = useLoad<Group[]>(`groups-${mine}`, () => api(`/api/groups/${mine ? "?mine=1" : ""}`));

  return (
    <div>
      <PageTitle>Groups</PageTitle>
      <div className="mb-4 flex gap-2" role="group" aria-label="Filter groups">
        <Chip active={!mine} onClick={() => setMine(false)}>All groups</Chip>
        <Chip active={mine} onClick={() => setMine(true)}>My groups</Chip>
      </div>
      {groups.loading && !groups.data ? <Spinner /> : groups.error ? <ErrorState error={groups.error} onRetry={groups.reload} /> : !groups.data?.length ? (
        <EmptyState icon={<Users className="size-8" />} title={mine ? "You haven't joined a group yet" : "No groups yet"}
          body={mine ? "Find one you like under All groups." : "Leaders will start groups like Choir, Football and Mission Prep."} />
      ) : (
        <ul className="space-y-3">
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
                  <span className="text-sm text-slate">{g.member_count} {g.member_count === 1 ? "member" : "members"}{g.my_role ? " · Joined" : ""}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
