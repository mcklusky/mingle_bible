"use client";

import { Camera, Download, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { BuddyToggle } from "@/components/Pathway";
import { ThemePicker } from "@/components/ThemePicker";
import { useAuth } from "@/components/Providers";
import { Avatar, Button, Card, Field, inputClass, LinkButton, Notice, PageTitle } from "@/components/ui";
import { api, ApiError, download } from "@/lib/api";
import { shrinkImage } from "@/lib/shrinkImage";
import { LANGUAGES, type Lang, useT } from "@/lib/i18n";
import { hasLeaderTools } from "@/lib/roles";
import type { GatheringPlace, Me, Named } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const STATUS: Record<Me["status"], string> = {
  active: "Active member",
  limited: "Friend of the Church",
  pending: "Waiting for approval",
  suspended: "Suspended",
  deleted: "Deleted",
};

export default function ProfilePage() {
  const { me, setMe, signOut } = useAuth();
  const t = useT();
  const router = useRouter();
  const [form, setForm] = useState(() => ({
    display_name: me?.display_name ?? "", first_name: me?.first_name ?? "", last_name: me?.last_name ?? "",
    bio: me?.bio ?? "", email: me?.email ?? "", privacy_show_phone: me?.privacy_show_phone ?? false,
    celebrate_birthday: me?.celebrate_birthday ?? false,
    sms_event_updates: me?.sms_event_updates ?? false,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);

  if (!me) return null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setSaved(false);
    try {
      setMe(await api<Me>("/api/me/", { method: "PATCH", body: { ...form, email: form.email || null } }));
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.data && typeof err.data === "object") {
        setErrors(Object.fromEntries(Object.entries(err.data).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)])));
      }
    } finally {
      setBusy(false);
    }
  }

  async function exportData() {
    setExporting(true);
    setErrors({});
    try {
      await download("/api/me/export/", "mingle-bible-my-data.json");
    } catch (err) {
      setErrors({ export: err instanceof ApiError ? err.message : "Download failed." });
    } finally {
      setExporting(false);
    }
  }

  async function uploadPhoto(file: File) {
    setPhotoBusy(true);
    setErrors({});
    try {
      const form = new FormData();
      form.append("photo", await shrinkImage(file, 512));
      setMe(await api<Me>("/api/me/photo/", { method: "PUT", form }));
    } catch (err) {
      setErrors({ photo: err instanceof ApiError ? (err.field("photo") ?? err.message) : "Upload failed." });
    } finally {
      setPhotoBusy(false);
    }
  }

  const text = (name: keyof typeof form, label: string, opts: { type?: string; autoComplete?: string } = {}) => (
    <Field label={label} error={errors[name]}>
      {(id, desc) => (
        <input id={id} aria-describedby={desc} aria-invalid={!!errors[name]} className={inputClass} type={opts.type ?? "text"} autoComplete={opts.autoComplete}
          value={String(form[name])} onChange={(e) => setForm({ ...form, [name]: e.target.value })} />
      )}
    </Field>
  );

  return (
    <div className="space-y-4">
      <PageTitle>{t("myProfile")}</PageTitle>
      <Card className="flex items-center gap-4">
        <div className="relative">
          <Avatar name={me.display_name} photo={me.photo} size={72} />
          <button type="button" onClick={() => photoInput.current?.click()} disabled={photoBusy} aria-label="Change photo"
            className="absolute -bottom-1 -right-1 grid size-9 place-items-center rounded-full bg-orange text-on-accent ring-2 ring-white">
            <Camera className="size-4" aria-hidden />
          </button>
          <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])} />
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold">{me.display_name}</p>
          <p className="text-sm text-slate">{me.phone}</p>
          <p className="text-sm font-semibold text-orange-deep">{STATUS[me.status]}</p>
        </div>
      </Card>
      {errors.photo && <Notice tone="warn">{errors.photo}</Notice>}

      <Card as="section">
        <form onSubmit={save} className="space-y-4">
          {text("display_name", "Name people see")}
          {text("first_name", "First name", { autoComplete: "given-name" })}
          {text("last_name", "Last name", { autoComplete: "family-name" })}
          <Field label="About me" error={errors.bio} hint="Up to 300 characters.">
            {(id, desc) => <textarea id={id} aria-describedby={desc} rows={3} maxLength={300} className={`${inputClass} py-3`} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />}
          </Field>
          {text("email", "Email (optional)", { type: "email", autoComplete: "email" })}
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-orange" checked={form.privacy_show_phone} onChange={(e) => setForm({ ...form, privacy_show_phone: e.target.checked })} />
            <span className="text-sm text-slate">Let event organisers see my phone number</span>
          </label>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-orange" checked={form.celebrate_birthday} onChange={(e) => setForm({ ...form, celebrate_birthday: e.target.checked })} />
            <span className="text-sm text-slate">Celebrate my birthday with my gathering place. They see the day, never the year or my age.</span>
          </label>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-orange" checked={form.sms_event_updates} onChange={(e) => setForm({ ...form, sms_event_updates: e.target.checked })} />
            <span className="text-sm text-slate">Send me event reminders and cancellation texts if push notifications don&apos;t reach me</span>
          </label>
          {saved && <Notice>Saved.</Notice>}
          <Button type="submit" full busy={busy}>{t("saveChanges")}</Button>
        </form>
      </Card>

      <Card as="section">
        <Field label={t("language")} error={errors.language} hint="Twi and Ga cover the main menus for now; the rest stays in English.">
          {(id, desc) => (
            <select id={id} aria-describedby={desc} className={inputClass} value={me.language}
              onChange={(e) => api<Me>("/api/me/", { method: "PATCH", body: { language: e.target.value as Lang } }).then(setMe, () => setErrors({ language: "Couldn't change the language. Try again." }))}>
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          )}
        </Field>
        <div className="mt-5"><ThemePicker /></div>
      </Card>

      <ChangePhone onChanged={setMe} />
      <WardTransfer />
      <MemberConversion />

      {hasLeaderTools(me) && <LinkButton variant="navy" href="/leader" className="w-full">{t("leaderTools")}</LinkButton>}
      {me.status === "active" && <BuddyToggle />}
      <div className="grid grid-cols-2 gap-2">
        <LinkButton variant="ghost" href="/passport">My Passport</LinkButton>
        <LinkButton variant="ghost" href="/service">Service hours</LinkButton>
        <LinkButton variant="ghost" href="/family" className="col-span-2">Family history</LinkButton>
        <LinkButton variant="ghost" href="/career">Career hub</LinkButton>
        <LinkButton variant="ghost" href="/mentors">Mentors</LinkButton>
      </div>
      <LinkButton variant="ghost" href="/feedback" className="w-full">{t("sendFeedback")}</LinkButton>
      <Button variant="ghost" full busy={exporting} onClick={exportData}>
        <Download className="size-4" aria-hidden /> Download my data
      </Button>
      {errors.export && <Notice tone="warn">{errors.export}</Notice>}
      <Button variant="danger" full onClick={() => { signOut(); router.replace("/login"); }}>
        <LogOut className="size-4" aria-hidden /> {t("logOut")}
      </Button>
      <DeleteAccount phone={me.phone} onDeleted={() => { signOut(); router.replace("/login"); }} />
    </div>
  );
}

function WardTransfer() {
  const { me, reloadMe } = useAuth();
  const [region, setRegion] = useState("");
  const [stake, setStake] = useState("");
  const [ward, setWard] = useState("");
  const [place, setPlace] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useLoad<{ request: { ward: string; stake: string; gathering_place: string; status: string; reason: string } | null }>(
    me?.membership_type === "member" ? "my-ward-change" : null,
    () => api<{ request: { ward: string; stake: string; gathering_place: string; status: string; reason: string } | null }>("/api/me/ward-change/"),
  );
  const regions = useLoad<Named[]>(me?.membership_type === "member" ? "regions" : null, () => api("/api/org/regions/"));
  const stakes = useLoad<Named[]>(region ? `ward-change-stakes-${region}` : null, () => api(`/api/org/stakes/?region=${region}`));
  const wards = useLoad<Named[]>(stake ? `ward-change-wards-${stake}` : null, () => api(`/api/org/wards/?stake=${stake}`));
  const places = useLoad<GatheringPlace[]>(stake ? `ward-change-places-${stake}` : null, () => api(`/api/org/gathering-places/?stake=${stake}`));

  useEffect(() => {
    if (request.data?.request?.status === "approved") void reloadMe();
  }, [request.data?.request?.status, reloadMe]);

  if (me?.membership_type !== "member") return null;

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      await api("/api/me/ward-change/", { method: "DELETE" });
      request.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't cancel that request.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/me/ward-change/", { body: { ward, gathering_place: place } });
      request.reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't send your transfer request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section" className="space-y-3">
      <h2 className="font-display text-lg font-bold">Change ward</h2>
      {request.data?.request?.status === "pending" ? (
        <>
          <Notice>Your request to move to {request.data.request.ward} ward ({request.data.request.stake}) at {request.data.request.gathering_place} is waiting for destination leaders. Your current ward access stays in place until they decide.</Notice>
          <Button variant="ghost" busy={busy} onClick={cancel}>Cancel request</Button>
        </>
      ) : (
        <>
          {request.data?.request?.status === "rejected" && <Notice tone="warn">Your last transfer request was declined{request.data.request.reason ? `: ${request.data.request.reason}` : "."} You can submit a new request below.</Notice>}
          {request.data?.request?.status === "approved" && <Notice>Your transfer was approved to {request.data.request.ward} ward ({request.data.request.stake}).</Notice>}
          {request.data?.request?.status === "cancelled" && <Notice>Your previous ward transfer request was cancelled. You can submit a new request below.</Notice>}
          {me.status !== "active" ? (
            <Notice>Ward transfers are available to active members.</Notice>
          ) : me.roles.length > 0 ? (
            <Notice>Ask a platform administrator to coordinate a ward transfer while you hold a leader role.</Notice>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <p className="text-sm text-slate">Choose your new ward. A leader there must approve the transfer before your placement changes.</p>
              <Field label="Region">{(id) => <select id={id} required className={inputClass} value={region} onChange={(e) => { setRegion(e.target.value); setStake(""); setWard(""); setPlace(""); }}><option value="">Choose a region</option>{(regions.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}</Field>
              <Field label="Stake">{(id) => <select id={id} required disabled={!region} className={inputClass} value={stake} onChange={(e) => { setStake(e.target.value); setWard(""); setPlace(""); }}><option value="">Choose a stake</option>{(stakes.loading ? [] : stakes.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}</Field>
              <Field label="Ward">{(id) => <select id={id} required disabled={!stake} className={inputClass} value={ward} onChange={(e) => setWard(e.target.value)}><option value="">Choose a ward</option>{(wards.loading ? [] : wards.data ?? []).map((w) => <option key={w.id} value={w.id} disabled={w.id === me.ward}>{w.name}{w.id === me.ward ? " (current)" : ""}</option>)}</select>}</Field>
              <Field label="Home gathering place">{(id) => <select id={id} required disabled={!stake} className={inputClass} value={place} onChange={(e) => setPlace(e.target.value)}><option value="">Choose a gathering place</option>{(places.loading ? [] : places.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}</Field>
              {error && <Notice tone="warn">{error}</Notice>}
              <Button type="submit" busy={busy} disabled={!ward || !place || request.loading}>Request transfer</Button>
            </form>
          )}
        </>
      )}
      {request.error && <Notice tone="warn">Couldn&apos;t load your transfer request. Refresh to try again.</Notice>}
    </Card>
  );
}

function MemberConversion() {
  const { me, reloadMe } = useAuth();
  const [region, setRegion] = useState("");
  const [stake, setStake] = useState("");
  const [ward, setWard] = useState("");
  const [place, setPlace] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useLoad<{ request: { ward: string; stake: string; gathering_place: string; status: string; reason: string } | null }>(
    me?.membership_type === "friend" ? "my-member-conversion" : null,
    () => api<{ request: { ward: string; stake: string; gathering_place: string; status: string; reason: string } | null }>("/api/me/member-conversion/"),
  );
  const regions = useLoad<Named[]>(me?.membership_type === "friend" ? "regions" : null, () => api("/api/org/regions/"));
  const stakes = useLoad<Named[]>(region ? `conversion-stakes-${region}` : null, () => api(`/api/org/stakes/?region=${region}`));
  const wards = useLoad<Named[]>(stake ? `conversion-wards-${stake}` : null, () => api(`/api/org/wards/?stake=${stake}`));
  const places = useLoad<GatheringPlace[]>(stake ? `conversion-places-${stake}` : null, () => api(`/api/org/gathering-places/?stake=${stake}`));

  useEffect(() => {
    if (request.data?.request?.status === "approved") void reloadMe();
  }, [request.data?.request?.status, reloadMe]);

  if (me?.membership_type !== "friend") return null;

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      await api("/api/me/member-conversion/", { method: "DELETE" });
      request.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't cancel that request.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/me/member-conversion/", { body: { ward, gathering_place: place } });
      request.reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't send your request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section" className="space-y-3">
      <h2 className="font-display text-lg font-bold">Become a member</h2>
      {request.data?.request?.status === "pending" ? (
        <>
          <Notice>Your request for {request.data.request.ward} ward ({request.data.request.stake}) is waiting for destination leaders. You keep your friend access until they decide.</Notice>
          <Button variant="ghost" busy={busy} onClick={cancel}>Cancel request</Button>
        </>
      ) : (
        <>
          {request.data?.request?.status === "rejected" && <Notice tone="warn">Your last request was declined{request.data.request.reason ? `: ${request.data.request.reason}` : "."} You can submit another request below.</Notice>}
          {request.data?.request?.status === "approved" && <Notice>Your member request was approved. Refresh the app to see your new access.</Notice>}
          {request.data?.request?.status === "cancelled" && <Notice>Your previous request was cancelled. You can submit another below.</Notice>}
          {me.status !== "limited" ? (
            <Notice>Member conversion requests are available to friends with an active account.</Notice>
          ) : me.roles.length > 0 ? (
            <Notice>Ask a platform administrator to coordinate this change while you hold a leader role.</Notice>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <p className="text-sm text-slate">Choose your ward. A destination leader must approve before member access begins.</p>
              <Field label="Region">{(id) => <select id={id} required className={inputClass} value={region} onChange={(e) => { setRegion(e.target.value); setStake(""); setWard(""); setPlace(""); }}><option value="">Choose a region</option>{(regions.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}</Field>
              <Field label="Stake">{(id) => <select id={id} required disabled={!region} className={inputClass} value={stake} onChange={(e) => { setStake(e.target.value); setWard(""); setPlace(""); }}><option value="">Choose a stake</option>{(stakes.loading ? [] : stakes.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}</Field>
              <Field label="Ward">{(id) => <select id={id} required disabled={!stake} className={inputClass} value={ward} onChange={(e) => setWard(e.target.value)}><option value="">Choose a ward</option>{(wards.loading ? [] : wards.data ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>}</Field>
              <Field label="Home gathering place">{(id) => <select id={id} required disabled={!stake} className={inputClass} value={place} onChange={(e) => setPlace(e.target.value)}><option value="">Choose a gathering place</option>{(places.loading ? [] : places.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}</Field>
              {error && <Notice tone="warn">{error}</Notice>}
              <Button type="submit" busy={busy} disabled={!ward || !place || request.loading}>Ask for member status</Button>
            </form>
          )}
        </>
      )}
      {request.error && <Notice tone="warn">Couldn&apos;t load your conversion request. Refresh to try again.</Notice>}
    </Card>
  );
}

function DeleteAccount({ phone, onDeleted }: { phone: string; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("code") ?? err.field("email") ?? err.message) : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  const sendCode = () => run(async () => {
    const r = await api<{ sent_to: string }>("/api/auth/otp/request/", { body: { phone }, auth: false });
    setSentTo(r.sent_to);
  });
  const confirm = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api("/api/me/", { method: "DELETE", body: { code } });
      onDeleted();
    });
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full py-3 text-sm font-semibold text-slate underline">
        Delete my account
      </button>
    );
  }
  return (
    <Card as="section" className="space-y-3">
      <h2 className="font-display text-lg font-bold">Delete my account</h2>
      <p className="text-sm text-slate">
        Your profile, photo, posts and comments are removed and you leave your groups and upcoming events.
        Past attendance is kept only as anonymous numbers. This can&apos;t be undone.
      </p>
      {!sentTo ? (
        <div className="flex gap-2">
          <Button variant="ghost" full onClick={() => setOpen(false)}>Keep my account</Button>
          <Button variant="danger" full busy={busy} onClick={sendCode}>Send me a code</Button>
        </div>
      ) : (
        <form onSubmit={confirm} className="space-y-3">
          <Field label={`Code sent to ${sentTo}`} error={error || undefined}>
            {(id, desc) => (
              <input id={id} aria-describedby={desc} aria-invalid={!!error} className={inputClass} inputMode="numeric"
                autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required value={code} onChange={(e) => setCode(e.target.value)} />
            )}
          </Field>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" full onClick={() => { setOpen(false); setSentTo(""); setCode(""); }}>Cancel</Button>
            <Button type="submit" variant="danger" full busy={busy}>Delete forever</Button>
          </div>
        </form>
      )}
      {error && !sentTo && <Notice tone="warn">{error}</Notice>}
    </Card>
  );
}

function ChangePhone({ onChanged }: { onChanged: (me: Me) => void }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<{ phone?: string; code?: string }>({});
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      if (!sentTo) {
        setSentTo((await api<{ sent_to: string }>("/api/me/phone/", { body: { phone } })).sent_to);
      } else {
        onChanged(await api<Me>("/api/me/phone/", { body: { phone, code } }));
        setOpen(false);
        setSentTo("");
        setCode("");
        setDone(true);
      }
    } catch (err) {
      if (err instanceof ApiError) setErrors({ phone: err.field("phone"), code: err.field("code") ?? (err.field("phone") ? undefined : err.message) });
      else setErrors({ code: "That didn't work." });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <>
        {done && <Notice>Phone number changed.</Notice>}
        <Button variant="ghost" full onClick={() => { setOpen(true); setDone(false); }}>Change phone number</Button>
      </>
    );
  }
  return (
    <Card as="section">
      <form onSubmit={submit} className="space-y-3">
        <h2 className="font-display text-lg font-bold">Change phone number</h2>
        <Field label="New phone number" error={errors.phone}>
          {(id, desc) => (
            <input id={id} aria-describedby={desc} aria-invalid={!!errors.phone} className={inputClass} type="tel" inputMode="tel"
              autoComplete="tel" required disabled={!!sentTo} value={phone} onChange={(e) => setPhone(e.target.value)} />
          )}
        </Field>
        {sentTo && (
          <Field label={`Code sent to ${sentTo}`} error={errors.code}>
            {(id, desc) => (
              <input id={id} aria-describedby={desc} aria-invalid={!!errors.code} className={inputClass} inputMode="numeric"
                autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required value={code} onChange={(e) => setCode(e.target.value)} />
            )}
          </Field>
        )}
        {!sentTo && errors.code && <Notice tone="warn">{errors.code}</Notice>}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" full onClick={() => { setOpen(false); setSentTo(""); setCode(""); setErrors({}); }}>Cancel</Button>
          <Button type="submit" full busy={busy}>{sentTo ? "Confirm" : "Send code"}</Button>
        </div>
      </form>
    </Card>
  );
}
