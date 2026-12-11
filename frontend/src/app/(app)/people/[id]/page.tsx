"use client";

import { ChevronLeft, MessageCircle, UserPlus } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/Providers";
import { Avatar, Button, Card, ErrorState, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { PersonProfile } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function PersonPreviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { me } = useAuth();
  const profile = useLoad<PersonProfile>(`person-profile-${id}`, () => api(`/api/people/${id}/profile/`));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function connect() {
    setBusy(true);
    setError(undefined);
    try {
      await api("/api/connections/", { body: { user_id: id } });
      profile.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  if (profile.loading && !profile.data) return <Spinner />;
  if (profile.error) return <ErrorState error={profile.error} onRetry={profile.reload} />;
  const person = profile.data!;
  const mine = me?.id === person.id;

  return (
    <div className="space-y-4">
      <button type="button" onClick={() => router.back()} className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> Back
      </button>

      <Card as="section" className="space-y-4 text-center">
        <Avatar name={person.display_name} photo={person.photo} size={96} />
        <div className="space-y-1">
          <PageTitle>{person.display_name}</PageTitle>
          {person.bio && <p className="whitespace-pre-line text-slate">{person.bio}</p>}
        </div>
        {!mine && <div className="flex flex-wrap justify-center gap-2">
          {person.connection === "connected" ? (
            <Link href={`/messages/${person.id}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-navy px-4 font-semibold text-white hover:bg-navy-soft">
              <MessageCircle className="size-4" aria-hidden /> Message
            </Link>
          ) : person.connection === "requested" ? (
            <span className="inline-flex min-h-11 items-center rounded-xl bg-mist px-4 text-sm font-semibold text-slate">Connection request sent</span>
          ) : person.connection === "declined" ? (
            <span className="inline-flex min-h-11 items-center rounded-xl bg-mist px-4 text-sm font-semibold text-slate">Request was declined</span>
          ) : person.can_request || person.connection === "incoming" ? (
            <Button busy={busy} onClick={connect}><UserPlus className="size-4" aria-hidden /> {person.connection === "incoming" ? "Accept request" : "Connect"}</Button>
          ) : null}
        </div>}
        {error && <Notice tone="warn">{error}</Notice>}
        {!mine && !person.can_request && !person.connection && <p className="text-sm text-slate">Attend an event to send a connection request.</p>}
      </Card>

      <section aria-labelledby="recent-posts" className="space-y-2">
        <h2 id="recent-posts" className="font-display text-lg font-bold">Posts you can see</h2>
        {!person.recent_posts.length ? <p className="text-sm text-slate">No recent posts are visible to you.</p> : (
          <ul className="space-y-2">
            {person.recent_posts.map((post) => (
              <Card as="li" key={post.id} className="space-y-2">
                {post.title && <h3 className="font-semibold">{post.title}</h3>}
                <p className="line-clamp-4 whitespace-pre-line break-words">{post.text}</p>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate">{timeAgo(post.created_at)}</span>
                  <Link href={`/posts/${post.id}`} className="inline-flex min-h-10 items-center font-semibold text-orange-deep underline underline-offset-2">View post and comment</Link>
                </div>
              </Card>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
