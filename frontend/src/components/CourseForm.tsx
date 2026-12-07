"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Card, Field, inputClass, Notice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { CATEGORY } from "@/lib/learning";
import type { Course, CourseCategory, Named, Person } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

/** Create (no `course`) or edit a class. The server checks the gathering place and teacher again. */
export function CourseForm({ course, onSaved }: { course?: Course; onSaved?: (c: Course) => void }) {
  const router = useRouter();
  const places = useLoad<Named[]>(course ? null : "course-places", () => api("/api/courses/places/"));
  const [f, setF] = useState(() => ({
    gathering_place: course?.gathering_place ?? "", title: course?.title ?? "", description: course?.description ?? "",
    category: course?.category ?? ("institute" as CourseCategory), schedule: course?.schedule ?? "",
    mode: course?.mode ?? "in_person", venue: course?.venue ?? "", meeting_url: course?.meeting_url ?? "",
    capacity: course?.capacity?.toString() ?? "", requires_approval: course?.requires_approval ?? false,
    starts_on: course?.starts_on ?? "", ends_on: course?.ends_on ?? "", is_published: course?.is_published ?? false,
  }));
  const [teacher, setTeacher] = useState<Person | null>(
    course?.teacher ? { id: course.teacher, display_name: course.teacher_name ?? "", photo: null } : null,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  if (!course && places.loading && !places.data) return <Spinner />;
  if (!course && !places.data?.length) return <Notice tone="warn">You don&apos;t have a leader role at a gathering place, so you can&apos;t add classes.</Notice>;
  const place = f.gathering_place || places.data?.[0]?.id || "";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setSaved(false);
    const body = {
      ...f, gathering_place: place, teacher: teacher?.id ?? null,
      capacity: f.capacity ? Number(f.capacity) : null, starts_on: f.starts_on || null, ends_on: f.ends_on || null,
    };
    try {
      const c = await api<Course>(course ? `/api/courses/${course.id}/` : "/api/courses/", { method: course ? "PATCH" : "POST", body });
      if (course) {
        setSaved(true);
        onSaved?.(c);
      } else router.replace(`/learn/${c.id}/manage`);
    } catch (err) {
      if (err instanceof ApiError && err.data && typeof err.data === "object") {
        setErrors(Object.fromEntries(Object.entries(err.data).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)])));
      } else setErrors({ detail: "That didn't work." });
    } finally {
      setBusy(false);
    }
  }

  const text = (name: "title" | "schedule" | "venue" | "meeting_url", label: string, hint?: string) => (
    <Field label={label} error={errors[name]} hint={hint}>
      {(id, desc) => <input id={id} aria-describedby={desc} aria-invalid={!!errors[name]} className={inputClass}
        type={name === "meeting_url" ? "url" : "text"} required={name === "title"} value={f[name]} onChange={(e) => setF({ ...f, [name]: e.target.value })} />}
    </Field>
  );

  return (
    <Card as="section">
      <form onSubmit={save} className="space-y-4">
        {!course && (places.data?.length ?? 0) > 1 && (
          <Field label="Gathering place" error={errors.gathering_place}>
            {(id) => (
              <select id={id} className={inputClass} value={place} onChange={(e) => setF({ ...f, gathering_place: e.target.value })}>
                {places.data!.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
          </Field>
        )}
        {text("title", "Class name")}
        <Field label="Type" error={errors.category}>
          {(id) => (
            <select id={id} className={inputClass} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as CourseCategory })}>
              {Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
        </Field>
        <Field label="About this class" error={errors.description}>
          {(id, desc) => <textarea id={id} aria-describedby={desc} rows={3} className={`${inputClass} py-3`} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}
        </Field>
        <TeacherPicker place={course?.gathering_place ?? place} value={teacher} onChange={setTeacher} error={errors.teacher} />
        {text("schedule", "When it meets", 'For example "Tuesdays, 6–7:30 pm"')}
        <fieldset className="space-y-2">
          <legend className="font-semibold">Where</legend>
          <div className="flex gap-4">
            {(["in_person", "online"] as const).map((m) => (
              <label key={m} className="flex min-h-11 items-center gap-2">
                <input type="radio" name="mode" className="size-5 accent-orange" checked={f.mode === m} onChange={() => setF({ ...f, mode: m })} />
                {m === "online" ? "Online" : "In person"}
              </label>
            ))}
          </div>
        </fieldset>
        {f.mode === "online" ? text("meeting_url", "Meeting link", "Only people in the class see it.") : text("venue", "Room or venue")}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts" error={errors.starts_on}>
            {(id) => <input id={id} type="date" className={inputClass} value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} />}
          </Field>
          <Field label="Ends" error={errors.ends_on}>
            {(id) => <input id={id} type="date" className={inputClass} value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} />}
          </Field>
        </div>
        <Field label="Places (optional)" error={errors.capacity} hint="Leave empty for no limit.">
          {(id, desc) => <input id={id} aria-describedby={desc} type="number" min={1} inputMode="numeric" className={inputClass} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} />}
        </Field>
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 size-5 accent-orange" checked={f.requires_approval} onChange={(e) => setF({ ...f, requires_approval: e.target.checked })} />
          <span>The teacher approves who joins</span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 size-5 accent-orange" checked={f.is_published} onChange={(e) => setF({ ...f, is_published: e.target.checked })} />
          <span>Published (people can see and join it)</span>
        </label>
        {errors.detail && <Notice tone="warn">{errors.detail}</Notice>}
        {saved && <Notice>Saved.</Notice>}
        <Button type="submit" full busy={busy}>{course ? "Save changes" : "Create class"}</Button>
      </form>
    </Card>
  );
}

export function TeacherPicker({ place, value, onChange, error }: { place: string; value: Person | null; onChange: (p: Person | null) => void; error?: string }) {
  const [q, setQ] = useState("");
  const results = useLoad<Person[]>(q.trim().length >= 2 && place ? `teachers-${place}-${q.trim()}` : null,
    () => api(`/api/courses/teachers/?gathering_place=${place}&q=${encodeURIComponent(q.trim())}`));
  return (
    <Field label="Teacher" error={error} hint={value ? undefined : "Type at least 2 letters of their name."}>
      {(id, desc) =>
        value ? (
          <div className="flex min-h-12 items-center justify-between rounded-xl border border-line px-4">
            <span className="font-semibold">{value.display_name}</span>
            <button type="button" className="min-h-11 text-sm font-semibold text-orange-deep underline" onClick={() => onChange(null)}>Change</button>
          </div>
        ) : (
          <div className="space-y-1">
            <input id={id} aria-describedby={desc} className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" />
            {results.error && <p className="text-sm text-slate">{results.error.message}</p>}
            {!!results.data?.length && (
              <ul className="overflow-hidden rounded-xl ring-1 ring-line">
                {results.data.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="block min-h-11 w-full px-4 text-left hover:bg-mist" onClick={() => { onChange(p); setQ(""); }}>{p.display_name}</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      }
    </Field>
  );
}
