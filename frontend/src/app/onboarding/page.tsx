"use client";

import { ChevronLeft, Church, HandHeart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { CallingSelect } from "@/components/CallingSelect";
import { GenderPicker } from "@/components/GenderPicker";
import { useAuth } from "@/components/Providers";
import { Button, Field, inputClass, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { GUIDELINES } from "@/lib/guidelines";
import type { GatheringPlace, Me, Named } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

type Kind = "member" | "friend";
const NEW_WARD = "new"; // picker value for "my ward or branch isn't listed"

export default function OnboardingPage() {
  const { me, ready, setMe } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [dob, setDob] = useState("");
  const [terms, setTerms] = useState(false);
  const [agree, setAgree] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  const [region, setRegion] = useState("");
  const [stake, setStake] = useState("");
  const [ward, setWard] = useState("");
  const [newWard, setNewWard] = useState("");
  const [newWardType, setNewWardType] = useState<"ward" | "branch">("ward");
  const [place, setPlace] = useState("");
  const [calling, setCalling] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [gender, setGender] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [learnMore, setLearnMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!ready) return;
    if (!me) router.replace("/login");
    else if (me.onboarded) router.replace("/");
  }, [me, ready, router]);

  const regions = useLoad<Named[]>(me ? "regions" : null, () => api("/api/org/regions/"));
  const stakes = useLoad<Named[]>(region ? `stakes-${region}` : null, () => api(`/api/org/stakes/?region=${region}`));
  const wards = useLoad<Named[]>(stake ? `wards-${stake}` : null, () => api(`/api/org/wards/?stake=${stake}`));
  const places = useLoad<GatheringPlace[]>(
    kind ? `places-${kind === "member" ? stake : "all"}` : null,
    () => api(`/api/org/gathering-places/${kind === "member" && stake ? `?stake=${stake}` : ""}`),
  );
  const interestList = useLoad<Named[]>(me ? "interests" : null, () => api("/api/interests/"));

  // Only one gathering place to choose from (the pilot): pick it for them.
  useEffect(() => {
    if (places.data?.length === 1) setPlace(places.data[0].id);
  }, [places.data]);

  if (!me || me.onboarded) return <Spinner />;

  const invite = typeof window !== "undefined" ? new URLSearchParams(location.search).get("invite") : null;

  async function submit() {
    setBusy(true);
    setErrors({});
    try {
      const updated = await api<Me>("/api/onboarding/", {
        body: {
          date_of_birth: dob, accept_terms: terms, accept_guidelines: agree, membership_type: kind,
          ...(kind === "member" && ward === NEW_WARD
            ? { stake, new_ward_name: newWard, new_ward_type: newWardType }
            : { ward: kind === "member" ? ward : undefined }),
          home_gathering_place: place, calling: kind === "member" ? calling : "", first_name: firstName, last_name: lastName, gender, interests,
          wants_to_learn_more: kind === "friend" && learnMore, invite_code: invite || undefined,
        },
      });
      setMe(updated);
      router.replace("/");
    } catch (e) {
      if (e instanceof ApiError && e.data && typeof e.data === "object") {
        const errs = Object.fromEntries(Object.entries(e.data).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)]));
        setErrors(errs);
        // send them back to the step with the problem
        if (errs.date_of_birth || errs.accept_terms || errs.accept_guidelines) setStep(0);
        else if (errs.ward || errs.new_ward_name || errs.stake || errs.home_gathering_place || errs.calling) setStep(2);
      } else {
        setErrors({ detail: e instanceof ApiError ? e.message : "Something went wrong." });
      }
    } finally {
      setBusy(false);
    }
  }

  const select = (label: string, value: string, set: (v: string) => void, items: Named[] | null, loading: boolean, error?: string) => (
    <Field label={label} error={error}>
      {(id, desc) => (
        <select id={id} aria-describedby={desc} className={inputClass} value={value} onChange={(e) => set(e.target.value)} disabled={loading || !items}>
          <option value="">{loading ? "Loading…" : "Choose…"}</option>
          {items?.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
      )}
    </Field>
  );

  const steps = [
    <section key="age" className="space-y-5">
      <h1 className="font-display text-2xl font-extrabold">Welcome! Let&apos;s get you set up</h1>
      <Field label="Date of birth" error={errors.date_of_birth} hint="Only used to confirm you are 18 or over. Never shown to anyone.">
        {(id, desc) => <input id={id} aria-describedby={desc} type="date" className={inputClass} value={dob} onChange={(e) => setDob(e.target.value)} max={new Date().toISOString().slice(0, 10)} />}
      </Field>
      <div className="space-y-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
        <h2 className="font-semibold">Our community agreement</h2>
        <p className="text-sm text-slate">To keep Mingle Bible safe and welcoming, I will:</p>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink">
          {GUIDELINES.map((g) => <li key={g}>{g}</li>)}
        </ol>
        <p className="text-xs text-slate">Moderators can hide posts and limit or suspend accounts that break this agreement.</p>
        <label className="flex items-start gap-3 border-t border-line pt-3">
          <input type="checkbox" className="mt-1 size-5 accent-orange" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span className="text-sm font-semibold">I agree to keep this community agreement.</span>
        </label>
      </div>
      {errors.accept_guidelines && <p role="alert" className="text-sm font-medium text-red-300">{errors.accept_guidelines}</p>}
      <label className="flex items-start gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
        <input type="checkbox" className="mt-1 size-5 accent-orange" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
        <span className="text-sm text-slate">
          I accept the <a className="font-semibold text-orange-deep underline" href="/terms" target="_blank">terms</a> and{" "}
          <a className="font-semibold text-orange-deep underline" href="/privacy" target="_blank">privacy policy</a>.
        </span>
      </label>
      {errors.accept_terms && <p role="alert" className="text-sm font-medium text-red-300">{errors.accept_terms}</p>}
      <Button full disabled={!dob || !agree || !terms} onClick={() => setStep(1)}>Continue</Button>
    </section>,

    <section key="kind" className="space-y-4">
      <h1 className="font-display text-2xl font-extrabold">Are you a member of the Church?</h1>
      {([
        ["member", Church, "Yes, I'm a member", "Choose your stake and ward. A leader will approve your account."],
        ["friend", HandHeart, "I'm a friend of the Church", "Join events and the community at your gathering place."],
      ] as const).map(([value, Icon, title, body]) => (
        <button key={value} type="button" onClick={() => { setKind(value); setStep(2); }}
          className={`flex w-full items-start gap-4 rounded-[var(--radius-card)] bg-surface p-5 text-left shadow-card ring-2 transition-colors ${kind === value ? "bg-orange/5 ring-orange" : "ring-line/70 hover:ring-slate/40"}`}>
          <Icon className="mt-0.5 size-7 shrink-0 text-orange-deep" aria-hidden />
          <span><span className="block font-semibold">{title}</span><span className="text-sm text-slate">{body}</span></span>
        </button>
      ))}
    </section>,

    <section key="place" className="space-y-4">
      <h1 className="font-display text-2xl font-extrabold">{kind === "member" ? "Your stake and ward" : "Your gathering place"}</h1>
      {kind === "member" && (
        <>
          {select("Region", region, (v) => { setRegion(v); setStake(""); setWard(""); }, regions.data, regions.loading)}
          {region && select("Stake", stake, (v) => { setStake(v); setWard(""); setPlace(""); }, stakes.data, stakes.loading)}
          {stake && select("Ward or branch", ward, setWard,
            wards.data && [...wards.data, { id: NEW_WARD, name: "My ward or branch isn't listed" }], wards.loading, errors.ward)}
          {stake && ward === NEW_WARD && (
            <div className="space-y-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
              <Field label="Name of your ward or branch" error={errors.new_ward_name} hint="A leader will check it when they approve you.">
                {(id, desc) => <input id={id} aria-describedby={desc} className={inputClass} maxLength={100} placeholder="e.g. Burma Hills Ward" value={newWard} onChange={(e) => setNewWard(e.target.value)} />}
              </Field>
              <fieldset className="flex gap-2">
                <legend className="sr-only">Ward or branch</legend>
                {(["ward", "branch"] as const).map((t) => (
                  <button key={t} type="button" aria-pressed={newWardType === t} onClick={() => setNewWardType(t)}
                    className={`min-h-11 flex-1 rounded-full text-sm font-semibold capitalize ${newWardType === t ? "bg-navy text-white" : "bg-surface text-slate ring-1 ring-line hover:bg-mist hover:text-ink"}`}>
                    {t}
                  </button>
                ))}
              </fieldset>
            </div>
          )}
        </>
      )}
      {(kind === "friend" || stake) && select("Gathering place", place, setPlace, places.data, places.loading, errors.home_gathering_place)}
      {kind === "member" && stake && <CallingSelect value={calling} onChange={setCalling} error={errors.calling} />}
      {kind === "friend" && (
        <label className="flex items-start gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
          <input type="checkbox" className="mt-1 size-5 accent-orange" checked={learnMore} onChange={(e) => setLearnMore(e.target.checked)} />
          <span className="text-sm text-slate">I&apos;d like to learn more about the Church (optional)</span>
        </label>
      )}
      <Button full disabled={!place || (kind === "member" && (!ward || !calling || (ward === NEW_WARD && newWard.trim().length < 2)))} onClick={() => setStep(3)}>Continue</Button>
    </section>,

    <section key="profile" className="space-y-4">
      <h1 className="font-display text-2xl font-extrabold">Tell us about you</h1>
      <Field label="First name" error={errors.first_name}>
        {(id, desc) => <input id={id} aria-describedby={desc} className={inputClass} autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />}
      </Field>
      <Field label="Last name (optional)">
        {(id) => <input id={id} className={inputClass} autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />}
      </Field>
      <GenderPicker value={gender} onChange={setGender} error={errors.gender} />
      {!!interestList.data?.length && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">What are you into? (optional)</legend>
          <div className="flex flex-wrap gap-2">
            {interestList.data.map((i) => {
              const on = interests.includes(i.id);
              return (
                <button key={i.id} type="button" aria-pressed={on}
                  onClick={() => setInterests(on ? interests.filter((x) => x !== i.id) : [...interests, i.id])}
                  className={`min-h-11 rounded-full px-4 text-sm font-semibold ${on ? "bg-navy text-white" : "bg-surface text-slate ring-1 ring-line hover:bg-mist hover:text-ink"}`}>
                  {i.name}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {errors.detail && <p role="alert" className="text-sm font-medium text-red-300">{errors.detail}</p>}
      <Button full variant="accent" busy={busy} disabled={!firstName.trim() || !gender} onClick={submit}>Finish</Button>
    </section>,
  ];

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] text-ink">
      <div className="mb-6 flex items-center gap-3">
        {step > 0 && (
          <button type="button" onClick={() => setStep(step - 1)} className="grid size-11 place-items-center rounded-full bg-surface ring-1 ring-line" aria-label="Back">
            <ChevronLeft className="size-5" aria-hidden />
          </button>
        )}
        <div className="flex flex-1 gap-1.5" aria-label={`Step ${step + 1} of 4`}>
          {[0, 1, 2, 3].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < step ? "bg-navy" : i === step ? "bg-orange" : "bg-line"}`} />)}
        </div>
      </div>
      {steps[step]}
    </main>
  );
}
