"use client";

import { GraduationCap } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useAuth } from "@/components/Providers";
import { Avatar, Button, Card, EmptyState, ErrorState, Field, inputClass, Notice, PageTitle, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

type Mentor = { id: string; user_id: string; name: string; topics: string; bio: string; available: boolean; place: string; status: "pending" | "approved" | "rejected" };
type Mentorship = { id: string; mentor: string; mentor_name: string; mentee: string; mentee_name: string; topic: string; message: string; status: "requested" | "active" | "ended" };

const PROFILE_STATUS = { pending: "Waiting for a leader to approve your profile.", approved: "Your profile is visible to members.", rejected: "A leader didn't approve your profile. Edit it and try again." };

function AskForm({ mentor, onDone }: { mentor: Mentor; onDone: () => void }) {
  const topics = mentor.topics.split(",").map((t) => t.trim()).filter(Boolean);
  const [topic, setTopic] = useState(topics[0] ?? "");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/mentorships/", { body: { mentor: mentor.user_id, topic, message } });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
      setBusy(false);
    }
  }
  return (
    <form onSubmit={ask} className="space-y-3 border-t border-line pt-3">
      <Field label="Topic">{(id) => <select id={id} className={inputClass} value={topic} onChange={(e) => setTopic(e.target.value)}>{topics.map((t) => <option key={t}>{t}</option>)}</select>}</Field>
      <Field label="A short note (optional)">{(id) => <textarea id={id} rows={2} maxLength={500} className={inputClass} value={message} onChange={(e) => setMessage(e.target.value)} />}</Field>
      {error && <Notice tone="warn">{error}</Notice>}
      <Button type="submit" busy={busy}>Send request</Button>
    </form>
  );
}

function MyProfile({ mine, onSaved }: { mine: Mentor | null; onSaved: () => void }) {
  const [f, setF] = useState({ topics: mine?.topics ?? "", bio: mine?.bio ?? "", available: mine?.available ?? true });
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api("/api/mentors/", { method: "PUT", body: f });
      setOpen(false);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }
  if (!open) {
    return (
      <Card className="space-y-2">
        <p className="font-semibold">{mine ? "Your mentor profile" : "Want to mentor others?"}</p>
        <p className="text-sm text-slate">{mine ? `${PROFILE_STATUS[mine.status]}${mine.available ? "" : " You're marked as not taking new mentees."}` : "Share what you know: careers, study, mission prep, starting a business."}</p>
        <Button variant="ghost" onClick={() => setOpen(true)}>{mine ? "Edit profile" : "Offer to mentor"}</Button>
      </Card>
    );
  }
  return (
    <Card as="section">
      <form onSubmit={save} className="space-y-3">
        <Field label="Topics" hint="Separate with commas, e.g. Careers, Study, Mission prep">{(id) => <input id={id} required maxLength={200} className={inputClass} value={f.topics} onChange={(e) => setF({ ...f, topics: e.target.value })} />}</Field>
        <Field label="About you">{(id) => <textarea id={id} required rows={3} maxLength={600} className={inputClass} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} />}</Field>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-orange" checked={f.available} onChange={(e) => setF({ ...f, available: e.target.checked })} /> Taking new mentees</label>
        {error && <Notice tone="warn">{error}</Notice>}
        <div className="flex gap-2">
          <Button type="submit" busy={busy}>Save</Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}

export default function MentorsPage() {
  const { me } = useAuth();
  const mentors = useLoad<{ results: Mentor[]; mine: Mentor | null }>("mentors", () => api("/api/mentors/"));
  const ships = useLoad<Mentorship[]>("mentorships", () => api("/api/mentorships/"));
  const [asking, setAsking] = useState<string>();
  const [error, setError] = useState<string>();

  async function act(id: string, action: "accept" | "decline" | "end") {
    setError(undefined);
    try {
      await api(`/api/mentorships/${id}/`, { body: { action } });
      ships.reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
    }
  }

  const live = (ships.data ?? []).filter((s) => s.status !== "ended");
  const asked = new Set(live.filter((s) => s.mentee === me?.id).map((s) => s.mentor));

  return (
    <div className="space-y-4">
      <PageTitle>Mentors</PageTitle>
      {error && <Notice tone="warn">{error}</Notice>}
      {!!live.length && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">My mentorships</h2>
          <ul className="space-y-2">
            {live.map((s) => {
              const iMentor = s.mentor === me?.id;
              const other = iMentor ? s.mentee : s.mentor;
              return (
                <Card as="li" key={s.id} className="space-y-2">
                  <p><strong>{iMentor ? s.mentee_name : s.mentor_name}</strong> · {s.topic}</p>
                  <p className="text-sm text-slate">{s.status === "requested" ? (iMentor ? "Asked you to be their mentor." : "Waiting for them to reply.") : iMentor ? "You're their mentor." : "Your mentor."}</p>
                  {s.message && <p className="text-sm">“{s.message}”</p>}
                  <div className="flex flex-wrap gap-2">
                    {s.status === "requested" && iMentor && <><Button onClick={() => act(s.id, "accept")}>Accept</Button><Button variant="ghost" onClick={() => act(s.id, "decline")}>Decline</Button></>}
                    {s.status === "active" && <Link href={`/messages/${other}`} className="inline-flex min-h-11 items-center rounded-full bg-navy px-5 font-semibold text-white">Message</Link>}
                    {!(s.status === "requested" && iMentor) && <Button variant="ghost" onClick={() => act(s.id, "end")}>{s.status === "requested" ? "Cancel request" : "End mentorship"}</Button>}
                  </div>
                </Card>
              );
            })}
          </ul>
        </section>
      )}

      {mentors.data && <MyProfile key={mentors.data.mine?.id ?? "new"} mine={mentors.data.mine} onSaved={mentors.reload} />}

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold">Find a mentor</h2>
        {mentors.loading && !mentors.data ? <Spinner /> : mentors.error ? <ErrorState error={mentors.error} onRetry={mentors.reload} /> : !mentors.data!.results.length ? (
          <EmptyState icon={<GraduationCap className="size-8" />} title="No mentors yet" body="When members offer to mentor and a leader approves them, they'll be listed here." />
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {mentors.data!.results.map((m) => (
              <Card as="li" key={m.id} className="space-y-2">
                <div className="flex items-center gap-3">
                  <Avatar name={m.name} photo={null} />
                  <div>
                    <p className="font-semibold">{m.name}</p>
                    <p className="text-sm text-slate">{m.place}</p>
                  </div>
                </div>
                <p className="text-sm font-semibold text-orange-deep">{m.topics}</p>
                <p className="text-sm">{m.bio}</p>
                {asked.has(m.user_id) ? <p className="text-sm text-slate">You&apos;ve asked this mentor.</p> : asking === m.id ? (
                  <AskForm mentor={m} onDone={() => { setAsking(undefined); ships.reload(); }} />
                ) : <Button variant="ghost" onClick={() => setAsking(m.id)}>Ask to be my mentor</Button>}
              </Card>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
