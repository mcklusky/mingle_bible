"use client";

import { Camera, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { useAuth } from "@/components/Providers";
import { Avatar, Button, Card, ErrorState, Field, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { shrinkImage } from "@/lib/shrinkImage";
import type { Group, UUID } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Member = { user: { id: UUID; display_name: string; photo: string | null }; role: "member" | "admin"; created_at: string };
type JoinRequest = { id: UUID; user_id: UUID; display_name: string; photo: string | null; status: string; created_at: string };

const msg = (e: unknown) => (e instanceof ApiError ? e.message : "That didn't work.");

export default function ManageGroupPage() {
  const { id } = useParams<{ id: string }>();
  const group = useLoad<Group>(`group-${id}`, () => api(`/api/groups/${id}/`));
  const members = useLoad<Member[]>(`group-members-${id}`, () => api(`/api/groups/${id}/members/`));
  const requests = useLoad<JoinRequest[]>(group.data?.is_private ? `group-requests-${id}` : null, () => api(`/api/groups/${id}/join-requests/`));

  if (group.loading && !group.data) return <Spinner />;
  if (group.error) return <ErrorState error={group.error} onRetry={group.reload} />;
  const g = group.data!;
  if (!g.can_manage) return <Notice tone="warn">Only the group&apos;s admins and leaders can manage it.</Notice>;

  return (
    <div className="space-y-4">
      <Link href={`/groups/${id}`} className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> {g.name}
      </Link>
      <PageTitle>Manage group</PageTitle>
      <Details group={g} onSaved={group.reload} />

      {g.is_private && (
        <section aria-labelledby="join-requests" className="space-y-2">
          <h2 id="join-requests" className="font-display text-lg font-bold">Join requests</h2>
          {requests.loading && !requests.data ? <Spinner /> : requests.error ? <ErrorState error={requests.error} onRetry={requests.reload} /> : !requests.data?.length ? (
            <p className="text-sm text-slate">No requests waiting.</p>
          ) : <ul className="space-y-2">{requests.data.map((r) => <JoinRequestRow key={r.id} groupId={id} request={r} onChanged={() => { requests.reload(); members.reload(); group.reload(); }} />)}</ul>}
        </section>
      )}

      <section aria-labelledby="members" className="space-y-2">
        <h2 id="members" className="font-display text-lg font-bold">Members ({g.member_count})</h2>
        {members.loading && !members.data ? (
          <Spinner />
        ) : members.error ? (
          <ErrorState error={members.error} onRetry={members.reload} />
        ) : (
          <ul className="space-y-2">
            {members.data!.map((m) => (
              <MemberRow key={m.user.id} groupId={id} member={m} onChanged={() => { members.reload(); group.reload(); }} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Details({ group, onSaved }: { group: Group; onSaved: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState({ name: group.name, description: group.description, is_private: group.is_private });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState<string>();
  const [saved, setSaved] = useState(false);
  const cover = useRef<HTMLInputElement>(null);

  async function run(what: string, fn: () => Promise<unknown>) {
    setBusy(what);
    setErrors({});
    setSaved(false);
    try {
      await fn();
      return true;
    } catch (e) {
      setErrors(e instanceof ApiError ? { name: e.field("name"), description: e.field("description"), cover_image: e.field("cover_image"), form: e.message } : { form: msg(e) });
      return false;
    } finally {
      setBusy(undefined);
    }
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run("save", () => api(`/api/groups/${group.id}/`, { method: "PATCH", body: form }))) {
      setSaved(true);
      onSaved();
    }
  };
  const upload = async (file: File) => {
    const body = new FormData();
    body.append("cover_image", await shrinkImage(file, 1200));
    if (await run("cover", () => api(`/api/groups/${group.id}/cover/`, { method: "PUT", form: body }))) onSaved();
  };
  const archive = async () => {
    if (!confirm(`Archive ${group.name}? It disappears from the groups list and members can no longer post.`)) return;
    if (await run("archive", () => api(`/api/groups/${group.id}/`, { method: "PATCH", body: { is_active: false } }))) router.replace("/groups");
  };

  return (
    <Card as="section" className="space-y-4">
      <div className="flex items-center gap-3">
        {group.cover_image ? (
          // eslint-disable-next-line @next/next/no-img-element -- resized WebP from the API
          <img src={group.cover_image} alt="" className="h-20 w-32 rounded-xl object-cover" />
        ) : (
          <div className="grid h-20 w-32 place-items-center rounded-xl bg-mist text-sm text-slate">No cover</div>
        )}
        <Button variant="ghost" busy={busy === "cover"} onClick={() => cover.current?.click()}>
          <Camera className="size-4" aria-hidden /> Change cover
        </Button>
        <input ref={cover} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </div>
      {errors.cover_image && <Notice tone="warn">{errors.cover_image}</Notice>}
      <form onSubmit={save} className="space-y-4">
        <Field label="Name" error={errors.name}>
          {(id, desc) => <input id={id} aria-describedby={desc} aria-invalid={!!errors.name} required maxLength={80} className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
        </Field>
        <Field label="Description" error={errors.description}>
          {(id, desc) => <textarea id={id} aria-describedby={desc} rows={3} className={`${inputClass} py-3`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}
        </Field>
        {saved && <Notice>Saved.</Notice>}
        <label className="flex items-center gap-3 text-sm font-semibold">
          <input type="checkbox" className="size-5 accent-orange" checked={form.is_private} onChange={(e) => setForm({ ...form, is_private: e.target.checked })} />
          Private group: approve requests before people join
        </label>
        {errors.form && !errors.name && !errors.description && !errors.cover_image && <Notice tone="warn">{errors.form}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={busy === "save"}>Save changes</Button>
          <Button type="button" variant="danger" busy={busy === "archive"} onClick={archive}>Archive group</Button>
        </div>
      </form>
    </Card>
  );
}

function JoinRequestRow({ groupId, request, onChanged }: { groupId: string; request: JoinRequest; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function decide(approve: boolean) {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/groups/${groupId}/join-requests/`, { method: "POST", body: { id: request.id, approve } });
      onChanged();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card as="li" className="flex flex-wrap items-center gap-3">
      <Avatar name={request.display_name} photo={request.photo} />
      <div className="min-w-0 flex-1"><p className="font-semibold">{request.display_name}</p><p className="text-xs text-slate">Asked to join {new Date(request.created_at).toLocaleDateString()}</p></div>
      <Button busy={busy} onClick={() => decide(true)}>Approve</Button>
      <Button variant="ghost" disabled={busy} onClick={() => decide(false)}>Decline</Button>
      {error && <Notice tone="warn">{error}</Notice>}
    </Card>
  );
}

function MemberRow({ groupId, member, onChanged }: { groupId: string; member: Member; onChanged: () => void }) {
  const { me } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const self = me?.id === member.user.id;

  async function act(method: "POST" | "DELETE", body?: unknown) {
    if (method === "DELETE" && !confirm(`Remove ${member.user.display_name} from the group?`)) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/groups/${groupId}/members/${member.user.id}/`, { method, body });
      onChanged();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="li" className="space-y-2">
      <div className="flex items-center gap-3">
        <Avatar name={member.user.display_name} photo={member.user.photo} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{member.user.display_name}{self && " (you)"}</p>
          <p className="text-sm text-slate">{member.role === "admin" ? "Group admin" : "Member"}</p>
        </div>
        {!self && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" busy={busy} onClick={() => act("POST", { role: member.role === "admin" ? "member" : "admin" })}>
              {member.role === "admin" ? "Make member" : "Make admin"}
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => act("DELETE")}>Remove</Button>
          </div>
        )}
      </div>
      {error && <Notice tone="warn">{error}</Notice>}
    </Card>
  );
}
