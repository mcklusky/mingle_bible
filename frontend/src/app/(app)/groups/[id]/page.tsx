"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Feed } from "@/components/Feed";
import { GroupCall } from "@/components/GroupCall";
import { useAuth } from "@/components/Providers";
import { Button, Card, ErrorState, LinkButton, Notice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { Group } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useAuth();
  const group = useLoad<Group>(`group-${id}`, () => api(`/api/groups/${id}/`), true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (group.loading && !group.data) return <Spinner />;
  if (group.error) return <ErrorState error={group.error} onRetry={group.reload} />;
  const g = group.data!;

  async function toggle() {
    if (g.my_role && !confirm(`Leave ${g.name}?`)) return;
    setBusy(true);
    setError(undefined);
    try {
      const action = g.my_role ? "leave" : g.is_private && g.my_join_request_status === "pending" ? "cancel-join-request" : "join";
      await api(`/api/groups/${id}/${action}/`, { method: "POST" });
      group.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  const canJoin = me?.status === "active" || me?.status === "limited";

  return (
    <div className="space-y-4">
      <Link href="/groups" className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> Groups
      </Link>
      <Card className="space-y-2">
        <h1 className="font-display text-2xl font-extrabold">{g.name}</h1>
        <p className="text-sm text-slate">{g.gathering_place_name} · {g.member_count} {g.member_count === 1 ? "member" : "members"}</p>
        {g.is_private && <p className="text-sm font-semibold text-orange-deep">Private group · approval required to join</p>}
        {g.description && <p className="whitespace-pre-line text-slate">{g.description}</p>}
        <div className="flex flex-wrap gap-2">
          {(g.my_role || canJoin) && (
            <Button variant={g.my_role || g.my_join_request_status === "pending" ? "ghost" : "primary"} busy={busy} onClick={toggle}>
              {g.my_role ? "Leave group" : g.is_private ? g.my_join_request_status === "pending" ? "Cancel request" : "Request to join" : "Join group"}
            </Button>
          )}
          {g.can_manage && <LinkButton variant="navy" href={`/groups/${g.id}/manage`}>Manage group</LinkButton>}
        </div>
        {error && <Notice tone="warn">{error}</Notice>}
        {g.my_role && me && canJoin && <GroupCall groupId={g.id} me={{ id: me.id, display_name: me.display_name, photo: me.photo }} />}
      </Card>
      {!g.my_role && g.is_private && g.my_join_request_status === "pending" && <Notice>Your request is waiting for a group admin to review.</Notice>}
      {!g.my_role && g.is_private && g.my_join_request_status === "rejected" && <Notice tone="warn">Your previous request was declined. You can request to join again.</Notice>}
      {g.my_role || g.can_manage ? (
        <Feed feedType="group" feedId={g.id} canAnnounce={g.can_manage} />
      ) : (
        <Notice>Join the group to see and share posts.</Notice>
      )}
    </div>
  );
}
