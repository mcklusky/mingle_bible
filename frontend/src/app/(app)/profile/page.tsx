"use client";

import {
  Bell, Briefcase, Camera, Check, ChevronDown, Download, GraduationCap, HandHeart, KeyRound, LayoutGrid, Lock, LogOut,
  ArrowRightLeft, BadgeCheck, Mail, MessageSquareText, Pencil, Phone, ShieldAlert, ShieldCheck, SlidersHorizontal, Stamp, Trash2, TreePine, UserPen, UserRound, Volume2,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CallingSelect } from "@/components/CallingSelect";
import { GenderPicker } from "@/components/GenderPicker";
import { InstallApp } from "@/components/InstallApp";
import { RingtonePicker } from "@/components/RingtonePicker";
import { ShareApp } from "@/components/ShareApp";
import { BuddyToggle } from "@/components/Pathway";
import { ThemePicker } from "@/components/ThemePicker";
import { useAuth } from "@/components/Providers";
import { Avatar, Badge, Button, Field, inputClass, Notice, PageTitle } from "@/components/ui";
import { api, ApiError, download } from "@/lib/api";
import { shrinkImage } from "@/lib/shrinkImage";
import { LANGUAGES, type Lang, useT } from "@/lib/i18n";
import { hasLeaderTools } from "@/lib/roles";
import type { GatheringPlace, Me, Named } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

import { ActionRow, Section, SwitchRow } from "@/components/SettingsRows";

const STATUS: Record<Me["status"], string> = {
  active: "Active member",
  limited: "Friend of the Church",
  pending: "Waiting for approval",
  suspended: "Suspended",
  deleted: "Deleted",
};

/** The editable profile fields, as the form holds them. */
const fromMe = (me: Me | null) => ({
  display_name: me?.display_name ?? "", first_name: me?.first_name ?? "", last_name: me?.last_name ?? "",
  bio: me?.bio ?? "", privacy_show_phone: me?.privacy_show_phone ?? false,
  celebrate_birthday: me?.celebrate_birthday ?? false,
  sms_event_updates: me?.sms_event_updates ?? false,
  calling: me?.calling ?? "",
  gender: me?.gender ?? "",
});

export default function ProfilePage() {
  const { me, setMe, signOut } = useAuth();
  const t = useT();
  const router = useRouter();
  const [form, setForm] = useState(() => fromMe(me));
  const nameInput = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 2500);
    return () => clearTimeout(t);
  }, [saved]);

  if (!me) return null;
  // Real name is locked once a leader has approved the account (decision 063).
  const nameLocked = me.status !== "pending";
  const dirty = JSON.stringify(form) !== JSON.stringify(fromMe(me));
  const edit = (patch: Partial<typeof form>) => { setForm({ ...form, ...patch }); setSaved(false); };
  const discard = () => { setForm(fromMe(me)); setErrors({}); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setSaved(false);
    try {
      const { first_name, last_name, ...rest } = form;
      const updated = await api<Me>("/api/me/", { method: "PATCH", body: nameLocked ? rest : { ...rest, first_name, last_name } });
      setMe(updated);
      setForm(fromMe(updated));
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

  const text = (name: "display_name" | "first_name" | "last_name", label: string, opts: { autoComplete?: string; ref?: React.Ref<HTMLInputElement> } = {}) => (
    <Field label={label} error={errors[name]}>
      {(id, desc) => (
        <input id={id} ref={opts.ref} aria-describedby={desc} aria-invalid={!!errors[name]} className={inputClass} autoComplete={opts.autoComplete}
          value={form[name]} onChange={(e) => edit({ [name]: e.target.value })} />
      )}
    </Field>
  );
  // Switches save on their own; other unsaved edits in the form are kept.
  const toggle = (name: "privacy_show_phone" | "celebrate_birthday" | "sms_event_updates") => (v: boolean) => {
    setForm((f) => ({ ...f, [name]: v }));
    setErrors((e) => ({ ...e, switches: "" }));
    api<Me>("/api/me/", { method: "PATCH", body: { [name]: v } }).then(setMe, () => {
      setForm((f) => ({ ...f, [name]: !v }));
      setErrors((e) => ({ ...e, switches: "Couldn't save that change. Try again." }));
    });
  };

  return (
    <div className="mx-auto max-w-5xl pb-24">
      <PageTitle>{t("myProfile")}</PageTitle>

      {/* Header: who you are, at a glance. */}
      <section className="surface-card mb-4 flex items-center gap-4 rounded-2xl p-4">
        <div className="relative shrink-0">
          <Avatar name={me.display_name} photo={me.photo} size={64} />
          <button type="button" onClick={() => photoInput.current?.click()} disabled={photoBusy} aria-label="Change photo"
            className="absolute -bottom-1 -right-1 grid size-8 place-items-center rounded-full bg-orange text-on-accent ring-2 ring-surface disabled:opacity-60">
            <Camera className="size-4" aria-hidden />
          </button>
          <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-bold leading-tight">{me.display_name}</p>
          <p className="truncate text-sm text-slate">{me.phone}</p>
          <Badge tone={me.status === "active" ? "success" : me.status === "suspended" ? "danger" : "neutral"} className="mt-1">{STATUS[me.status]}</Badge>
        </div>
        <Button variant="ghost" size="sm" onClick={() => nameInput.current?.focus()} className="shrink-0">
          <Pencil className="size-4" aria-hidden /> <span className="hidden sm:inline">Edit profile</span><span className="sm:hidden">Edit</span>
        </Button>
      </section>
      {errors.photo && <div className="mb-4"><Notice tone="warn">{errors.photo}</Notice></div>}

      <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start lg:gap-4 lg:space-y-0">
        <div className="space-y-4">
          <Section title="Personal information" icon={UserRound}>
            <form id="profile-form" onSubmit={save} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {text("display_name", "Name people see", { ref: nameInput })}
                {nameLocked ? (
                  <LockedRow label="Real name" value={`${me.first_name} ${me.last_name}`.trim() || "Not set"} hint="Changes need a leader's approval." />
                ) : (
                  <>
                    {text("first_name", "First name", { autoComplete: "given-name" })}
                    {text("last_name", "Last name", { autoComplete: "family-name" })}
                  </>
                )}
              </div>
              <Field label="About me" error={errors.bio} hint={`${form.bio.length}/300`}>
                {(id, desc) => <textarea id={id} aria-describedby={desc} rows={2} maxLength={300} className={`${inputClass} min-h-0 py-2.5`} value={form.bio} onChange={(e) => edit({ bio: e.target.value })} />}
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <GenderPicker value={form.gender} onChange={(gender) => edit({ gender })} error={errors.gender} />
                {me.membership_type === "member" && <CallingSelect value={form.calling} onChange={(calling) => edit({ calling })} error={errors.calling} />}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <LockedRow label="Email" value={me.email || "Not set"} hint="Change it under Account." />
                <LockedRow label="Phone" value={me.phone} hint="Change it under Account." />
              </div>
            </form>
          </Section>

          <Section title="Account" icon={KeyRound} flush>
            <ChangePhone onChanged={setMe} />
            <ChangeEmail current={me.email} onChanged={setMe} />
            {nameLocked && <NameChange me={me} onChanged={setMe} />}
            <WardTransfer />
            <MemberConversion />
          </Section>

          <Section title="Tools" icon={LayoutGrid}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-3">
              {[
                ...(hasLeaderTools(me) ? [{ href: "/leader", label: t("leaderTools"), Icon: ShieldCheck }] : []),
                { href: "/passport", label: "My Passport", Icon: Stamp },
                { href: "/service", label: "Service hours", Icon: HandHeart },
                { href: "/family", label: "Family history", Icon: TreePine },
                { href: "/career", label: "Career hub", Icon: Briefcase },
                { href: "/mentors", label: "Mentors", Icon: GraduationCap },
                { href: "/feedback", label: t("sendFeedback"), Icon: MessageSquareText },
              ].map(({ href, label, Icon }) => (
                <Link key={href} href={href}
                  className="flex min-h-[4.5rem] flex-col items-start justify-between gap-2 rounded-xl bg-mist/60 p-3 text-sm font-semibold ring-1 ring-line transition-colors hover:bg-mist">
                  <Icon className="size-5 text-orange-deep" aria-hidden /> {label}
                </Link>
              ))}
            </div>
          </Section>
        </div>

        <div className="space-y-4">
          <Section title="Privacy and notifications" icon={Bell} flush>
            <SwitchRow label="Show my phone to event organisers" checked={form.privacy_show_phone} onChange={toggle("privacy_show_phone")} />
            <SwitchRow label="Celebrate my birthday" hint="Your gathering place sees the day, never the year or your age." checked={form.celebrate_birthday} onChange={toggle("celebrate_birthday")} />
            <SwitchRow label="Event texts as a backup" hint="Reminders and cancellations by SMS if push notifications don't reach you." checked={form.sms_event_updates} onChange={toggle("sms_event_updates")} />
            {errors.switches && <p role="alert" className="px-4 py-2 text-sm text-red-700">{errors.switches}</p>}
            {me.status === "active" && <BuddyToggle />}
          </Section>

          <Section title="Preferences" icon={SlidersHorizontal}>
            <div className="space-y-4">
              <Field label={t("language")} error={errors.language} hint="Twi and Ga cover the main menus for now.">
                {(id, desc) => (
                  <select id={id} aria-describedby={desc} className={inputClass} value={me.language}
                    onChange={(e) => api<Me>("/api/me/", { method: "PATCH", body: { language: e.target.value as Lang } }).then(setMe, () => setErrors({ language: "Couldn't change the language. Try again." }))}>
                    {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                  </select>
                )}
              </Field>
              <ThemePicker />
              <details className="group rounded-xl ring-1 ring-line">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold">
                  <span className="flex items-center gap-2"><Volume2 className="size-4 text-orange-deep" aria-hidden /> Sounds</span>
                  <ChevronDown className="size-4 text-slate transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="border-t border-line"><RingtonePicker /></div>
              </details>
            </div>
          </Section>

          <InstallApp />
          <ShareApp />

          <Section title="Your data and account" icon={ShieldAlert} tone="danger" flush>
            <button type="button" disabled={exporting} onClick={exportData}
              className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm font-semibold hover:bg-mist/60 disabled:opacity-60">
              <Download className="size-4 text-slate" aria-hidden /> {exporting ? "Preparing your data…" : "Download my data"}
            </button>
            {errors.export && <div className="px-4 pb-3"><Notice tone="warn">{errors.export}</Notice></div>}
            <button type="button" onClick={() => { signOut(); router.replace("/login"); }}
              className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm font-semibold hover:bg-mist/60">
              <LogOut className="size-4 text-slate" aria-hidden /> {t("logOut")}
            </button>
            <DeleteAccount phone={me.phone} onDeleted={() => { signOut(); router.replace("/login"); }} />
          </Section>
        </div>
      </div>

      {/* Save bar: appears when the profile form has unsaved changes, above the bottom menu on phones. */}
      {(dirty || saved) && (
        <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 px-3 md:bottom-6">
          <div role="status" className="mx-auto flex max-w-xl items-center gap-2 rounded-2xl bg-navy px-4 py-2.5 text-white shadow-lg">
            {dirty ? (
              <>
                <p className="min-w-0 flex-1 truncate text-sm font-semibold">Unsaved changes</p>
                <button type="button" onClick={discard} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-white/80 hover:bg-white/10">Discard</button>
                <Button type="submit" form="profile-form" variant="accent" size="sm" busy={busy} className="min-h-10">{t("saveChanges")}</Button>
              </>
            ) : (
              <p className="flex flex-1 items-center gap-2 text-sm font-semibold"><Check className="size-4" aria-hidden /> Saved</p>
            )}
          </div>
        </div>
      )}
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
  const [open, setOpen] = useState(false);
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
    <ActionRow icon={ArrowRightLeft} title="Change ward" description="Move to another ward. A leader there approves it." open={open || request.data?.request?.status === "pending"}
      status={request.data?.request?.status === "pending" ? "Request waiting for a leader." : undefined} onToggle={() => setOpen(!open)}>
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
    </ActionRow>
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
  const [open, setOpen] = useState(false);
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
    <ActionRow icon={BadgeCheck} title="Become a member" description="Ask to join a ward as a member." open={open || request.data?.request?.status === "pending"}
      status={request.data?.request?.status === "pending" ? "Request waiting for a leader." : undefined} onToggle={() => setOpen(!open)}>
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
    </ActionRow>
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
      <button type="button" onClick={() => setOpen(true)}
        className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm font-semibold text-red-300 hover:bg-red-500/10">
        <Trash2 className="size-4" aria-hidden /> Delete my account
      </button>
    );
  }
  return (
    <div className="space-y-3 p-4">
      <h3 className="font-semibold text-red-300">Delete my account</h3>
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
    </div>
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

  const close = () => { setOpen(false); setSentTo(""); setCode(""); setErrors({}); };
  return (
    <ActionRow icon={Phone} title="Change phone number" description="We'll text a code to the new number." open={open}
      status={done ? "Phone number changed." : undefined} onToggle={() => (open ? close() : (setOpen(true), setDone(false)))}>
      <form onSubmit={submit} className="space-y-3">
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
        <div className="flex justify-end gap-2">
          <Button type="button" variant="quiet" onClick={close}>Cancel</Button>
          <Button type="submit" busy={busy}>{sentTo ? "Confirm" : "Send code"}</Button>
        </div>
      </form>
    </ActionRow>
  );
}

function LockedRow({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div>
      <p className="text-sm font-semibold">{label}</p>
      <p className="mt-1.5 flex min-h-12 items-center gap-2 rounded-xl bg-mist px-4 text-ink">
        <Lock className="size-4 shrink-0 text-slate" aria-hidden /><span className="truncate">{value}</span>
      </p>
      <p className="mt-1 text-xs text-slate">{hint}</p>
    </div>
  );
}

function ChangeEmail({ current, onChanged }: { current: string | null; onChanged: (me: Me) => void }) {
  // "?add=email" comes from Home's "Confirm my email" (that activates new members).
  const [open, setOpen] = useState(useSearchParams().get("add") === "email" && !current);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ sent_to: string; old_sent_to: string | null } | null>(null);
  const [code, setCode] = useState("");
  const [oldCode, setOldCode] = useState("");
  const [errors, setErrors] = useState<{ email?: string; code?: string; old_code?: string; detail?: string }>({});
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  function reset() {
    setOpen(false); setSent(null); setCode(""); setOldCode(""); setErrors({});
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      if (!sent) {
        setSent(await api<{ sent_to: string; old_sent_to: string | null }>("/api/me/email/", { body: { email } }));
      } else {
        onChanged(await api<Me>("/api/me/email/", { body: { email, code, ...(sent.old_sent_to ? { old_code: oldCode } : {}) } }));
        reset();
        setDone(true);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const f = { email: err.field("email"), code: err.field("code"), old_code: err.field("old_code") };
        setErrors({ ...f, detail: f.email || f.code || f.old_code ? undefined : err.message });
      } else setErrors({ detail: "That didn't work." });
    } finally {
      setBusy(false);
    }
  }

  const codeInput = (label: string, value: string, set: (v: string) => void, error?: string) => (
    <Field label={label} error={error}>
      {(id, desc) => (
        <input id={id} aria-describedby={desc} aria-invalid={!!error} className={inputClass} inputMode="numeric"
          autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required value={value} onChange={(e) => set(e.target.value)} />
      )}
    </Field>
  );

  return (
    <ActionRow icon={Mail} title={current ? "Change email" : "Add an email"} open={open}
      description={current ? "We'll send codes to the new and current address." : "For sign-in codes and receipts."}
      status={done ? "Email confirmed." : undefined} onToggle={() => (open ? reset() : (setOpen(true), setDone(false)))}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="New email" error={errors.email}>
          {(id, desc) => (
            <input id={id} aria-describedby={desc} aria-invalid={!!errors.email} className={inputClass} type="email"
              autoComplete="email" required disabled={!!sent} value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
        </Field>
        {sent && codeInput(`Code sent to ${sent.sent_to}`, code, setCode, errors.code)}
        {sent?.old_sent_to && codeInput(`Code sent to your current email, ${sent.old_sent_to}`, oldCode, setOldCode, errors.old_code)}
        {errors.detail && <Notice tone="warn">{errors.detail}</Notice>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="quiet" onClick={reset}>Cancel</Button>
          <Button type="submit" busy={busy}>{sent ? "Confirm" : "Send codes"}</Button>
        </div>
      </form>
    </ActionRow>
  );
}

type NameRequest = { first_name: string; last_name: string; status: "pending" | "approved" | "rejected" | "cancelled"; reason: string };

function NameChange({ me, onChanged }: { me: Me; onChanged: (me: Me) => void }) {
  const mine = useLoad<{ request: NameRequest | null; next_allowed_at: string | null }>("my-name-change", () => api("/api/me/name-change/"));
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState(me.first_name);
  const [last, setLast] = useState(me.last_name);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const req = mine.data?.request;
  const nextAt = mine.data?.next_allowed_at;

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(undefined);
    try {
      await work();
      setOpen(false);
      mine.reload();
      onChanged(await api<Me>("/api/me/"));
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("first_name") ?? err.field("last_name") ?? err.message) : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  const nextDay = nextAt && new Date(nextAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const status = req?.status === "pending" ? `Waiting for a leader: ${req.first_name} ${req.last_name}`
    : nextAt ? `You can ask again from ${nextDay}.`
    : req?.status === "rejected" ? `Not approved${req.reason ? `: ${req.reason}` : "."}` : undefined;
  return (
    <ActionRow icon={UserPen} title="Request a name change" description="A leader checks it first. Once every 60 days." open={open || req?.status === "pending"}
      status={status} onToggle={() => setOpen(!open)}>
      {req?.status === "pending" ? (
        <>
          <Button variant="ghost" size="sm" busy={busy} onClick={() => run(() => api("/api/me/name-change/", { method: "DELETE" }))}>Withdraw request</Button>
          {error && <Notice tone="warn">{error}</Notice>}
        </>
      ) : nextAt ? (
        <p className="text-sm text-slate">You changed your name recently. You can ask for another change from {nextDay}.</p>
      ) : (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => api("/api/me/name-change/", { body: { first_name: first, last_name: last, note } })); }}>
        <Field label="First name">
          {(id) => <input id={id} className={inputClass} required maxLength={60} autoComplete="given-name" value={first} onChange={(e) => setFirst(e.target.value)} />}
        </Field>
        <Field label="Last name">
          {(id) => <input id={id} className={inputClass} required maxLength={60} autoComplete="family-name" value={last} onChange={(e) => setLast(e.target.value)} />}
        </Field>
        <Field label="Why? (optional)" hint="For example: I got married.">
          {(id, desc) => <input id={id} aria-describedby={desc} className={inputClass} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        {error && <Notice tone="warn">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="quiet" onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="submit" busy={busy}>Send to a leader</Button>
        </div>
      </form>
      )}
    </ActionRow>
  );
}
