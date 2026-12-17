"use client";

import { MessageCircle, Search, UserPlus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { Avatar, Button, Card, Chip, EmptyState, ErrorState, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { Connections, ConversationRow, PersonWithConnection } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

import { PushToggle } from "../notifications/PushToggle";

type Tab = "chats" | "requests" | "people";

export default function MessagesPage() {
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "chats");
  const conns = useLoad<Connections>("connections", () => api("/api/connections/"));
  const incoming = conns.data?.incoming.length ?? 0;

  return (
    <div className="space-y-4">
      <PageTitle>Messages</PageTitle>
      <PushToggle />
      <div className="flex gap-2" role="tablist" aria-label="Messages">
        <Chip active={tab === "chats"} onClick={() => setTab("chats")}>Chats</Chip>
        <Chip active={tab === "requests"} onClick={() => setTab("requests")}>Requests{incoming ? ` (${incoming})` : ""}</Chip>
        <Chip active={tab === "people"} onClick={() => setTab("people")}>Find people</Chip>
      </div>
      {tab === "chats" && <Chats />}
      {tab === "requests" && <Requests conns={conns} />}
      {tab === "people" && <People canRequest={conns.data?.can_request ?? true} onChange={conns.reload} />}
      <p className="text-center text-xs text-slate">
        You can only message people you&apos;re connected with. Block or report anyone who makes you uncomfortable.
      </p>
    </div>
  );
}

function Chats() {
  const list = useLoad<ConversationRow[]>("conversations", () => api("/api/conversations/"));
  if (list.loading && !list.data) return <Spinner />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;
  if (!list.data!.length) return <EmptyState icon={<MessageCircle className="size-8" />} title="No chats yet" body="Connect with someone, then say hello." />;
  return (
    <ul className="space-y-2">
      {list.data!.map((c) => (
        <li key={c.user.id}>
          <Link href={`/messages/${c.user.id}`} className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface px-4 py-3 hover:ring-2 hover:ring-navy/10">
            <Avatar name={c.user.display_name} photo={c.user.photo} />
            <span className="min-w-0 flex-1">
              <span className="flex justify-between gap-2">
                <span className={`truncate ${c.unread ? "font-extrabold" : "font-semibold"}`}>{c.user.display_name}</span>
                {c.last && <span className="shrink-0 text-xs text-slate">{timeAgo(c.last.created_at)}</span>}
              </span>
              <span className="block truncate text-sm text-slate">
                {c.last ? (c.last.hidden ? "Message removed" : `${c.last.mine ? "You: " : ""}${c.last.text || (c.last.audio ? "🎤 Voice note" : c.last.video_state ? "🎬 Video" : c.last.image ? "📷 Photo" : "")}`) : ""}
              </span>
            </span>
            {c.unread > 0 && <span className="grid size-6 place-items-center rounded-full bg-orange text-xs font-bold text-on-accent" aria-label={`${c.unread} unread`}>{c.unread}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Requests({ conns }: { conns: ReturnType<typeof useLoad<Connections>> }) {
  const [error, setError] = useState<string>();
  if (conns.loading && !conns.data) return <Spinner />;
  if (conns.error) return <ErrorState error={conns.error} onRetry={conns.reload} />;
  const d = conns.data!;

  async function act(id: string, action: "accept" | "decline" | "cancel") {
    setError(undefined);
    try {
      await (action === "cancel" ? api(`/api/connections/${id}/`, { method: "DELETE" }) : api(`/api/connections/${id}/`, { body: { action } }));
      conns.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    }
  }

  return (
    <div className="space-y-4">
      {error && <Notice tone="warn">{error}</Notice>}
      <section className="space-y-2" aria-labelledby="incoming">
        <h2 id="incoming" className="font-display font-bold">Waiting for you</h2>
        {!d.incoming.length && <p className="text-sm text-slate">No new requests.</p>}
        {d.incoming.map((c) => (
          <Card key={c.id} className="flex flex-wrap items-center gap-3">
            <Avatar name={c.user.display_name} photo={c.user.photo} />
            <span className="flex-1 font-semibold">{c.user.display_name}</span>
            <Button onClick={() => act(c.id, "accept")}>Accept</Button>
            <Button variant="ghost" onClick={() => act(c.id, "decline")}>Decline</Button>
          </Card>
        ))}
      </section>
      {!!d.outgoing.length && (
        <section className="space-y-2" aria-labelledby="outgoing">
          <h2 id="outgoing" className="font-display font-bold">You asked</h2>
          {d.outgoing.map((c) => (
            <Card key={c.id} className="flex items-center gap-3">
              <Avatar name={c.user.display_name} photo={c.user.photo} />
              <span className="flex-1 font-semibold">{c.user.display_name}</span>
              <Button variant="ghost" onClick={() => act(c.id, "cancel")}>Cancel</Button>
            </Card>
          ))}
        </section>
      )}
      <section className="space-y-2" aria-labelledby="connected">
        <h2 id="connected" className="font-display font-bold">Connections ({d.connected.length})</h2>
        {d.connected.map((c) => (
          <Link key={c.id} href={`/messages/${c.user.id}`} className="flex min-h-14 items-center gap-3 rounded-2xl bg-surface px-4 py-2 hover:ring-2 hover:ring-navy/10">
            <Avatar name={c.user.display_name} photo={c.user.photo} />
            <span className="flex-1 font-semibold">{c.user.display_name}</span>
            <MessageCircle className="size-5 text-orange-deep" aria-hidden />
          </Link>
        ))}
      </section>
    </div>
  );
}

function People({ canRequest, onChange }: { canRequest: boolean; onChange: () => void }) {
  const [q, setQ] = useState("");
  const term = q.trim();
  const list = useLoad<PersonWithConnection[]>(term.length === 1 ? null : `people-${term}`, () => api(`/api/people/?q=${encodeURIComponent(term)}`));
  const [error, setError] = useState<string>();

  async function connect(id: string) {
    setError(undefined);
    try {
      await api("/api/connections/", { body: { user_id: id } });
      list.reload();
      onChange();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    }
  }

  return (
    <div className="space-y-3">
      <label className="relative block">
        <span className="sr-only">Search by name</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate" aria-hidden />
        <input className={`${inputClass} pl-12`} placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {!canRequest && <Notice>You can send connection requests after you&apos;ve attended an event. You can still accept requests.</Notice>}
      {error && <Notice tone="warn">{error}</Notice>}
      {list.loading && !list.data ? <Spinner /> : list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : (
        <ul className="space-y-2">
          {!term && <li className="text-sm text-slate">People at your gathering place</li>}
          {list.data?.map((p) => (
            <Card as="li" key={p.id} className="flex items-center gap-3">
              <Link href={`/people/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1">
                <Avatar name={p.display_name} photo={p.photo} />
                <span className="truncate font-semibold">{p.display_name}</span>
              </Link>
              {p.connection === "connected" ? (
                <Link href={`/messages/${p.id}`} className="min-h-11 content-center font-semibold text-orange-deep underline">Message</Link>
              ) : p.connection === "requested" ? (
                <span className="text-sm text-slate">Requested</span>
              ) : (
                <Button variant="ghost" disabled={!canRequest && p.connection !== "incoming"} onClick={() => connect(p.id)}>
                  <UserPlus className="size-4" aria-hidden /> {p.connection === "incoming" ? "Accept" : "Connect"}
                </Button>
              )}
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
