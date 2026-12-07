"use client";

import { Award, BookOpen, CalendarCheck, Church, HeartHandshake, Sparkles } from "lucide-react";

import { useAuth } from "@/components/Providers";
import { Card, EmptyState, ErrorState, PageTitle, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

type StampKind = "event" | "devotional" | "service" | "temple" | "class";
type PassportData = {
  name: string; since: string; service_hours: string; places_visited: number;
  counts: Record<StampKind, number>;
  stamps: { kind: StampKind; title: string; place: string; date: string | null }[];
};

const STAMP: Record<StampKind, { label: string; Icon: typeof Award; tone: string }> = {
  event: { label: "Events", Icon: CalendarCheck, tone: "bg-navy text-white" },
  devotional: { label: "Devotionals", Icon: Sparkles, tone: "bg-navy-soft text-white" },
  service: { label: "Service", Icon: HeartHandshake, tone: "bg-orange text-navy" },
  temple: { label: "Temple trips", Icon: Church, tone: "bg-white text-navy ring-2 ring-navy" },
  class: { label: "Classes", Icon: BookOpen, tone: "bg-orange-deep text-white" },
};

export default function PassportPage() {
  const { me } = useAuth();
  const p = useLoad<PassportData>("passport", () => api("/api/passport/"), true);
  if (p.loading && !p.data) return <Spinner />;
  if (p.error) return <ErrorState error={p.error} onRetry={p.reload} />;
  const d = p.data!;

  return (
    <div className="space-y-4">
      <PageTitle>YSA Passport</PageTitle>
      <Card className="space-y-3 bg-navy text-white">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange">Mingle Bible Passport</p>
        <p className="font-display text-2xl font-extrabold">{d.name || me?.display_name}</p>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat value={d.stamps.length} label="stamps" />
          <Stat value={Number(d.service_hours)} label="service hours" />
          <Stat value={d.places_visited} label="places" />
        </div>
      </Card>

      <div className="grid grid-cols-5 gap-2">
        {(Object.keys(STAMP) as StampKind[]).map((k) => {
          const { label, Icon } = STAMP[k];
          return (
            <div key={k} className="flex flex-col items-center gap-1 rounded-2xl bg-white p-2 text-center">
              <Icon className="size-5 text-orange-deep" aria-hidden />
              <span className="font-display text-lg font-bold">{d.counts[k]}</span>
              <span className="text-[11px] leading-tight text-slate">{label}</span>
            </div>
          );
        })}
      </div>

      {!d.stamps.length ? (
        <EmptyState icon={<Award className="size-8" />} title="Your first stamp is waiting" body="Get checked in at an event, finish a class or join a service project." />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {d.stamps.map((s, i) => {
            const { Icon, tone, label } = STAMP[s.kind];
            return (
              <li key={i} className="flex flex-col items-center gap-2 rounded-2xl bg-white p-3 text-center">
                <span className={`grid size-14 -rotate-6 place-items-center rounded-full border-2 border-dashed border-current/40 ${tone}`} aria-label={label}>
                  <Icon className="size-6" aria-hidden />
                </span>
                <span className="line-clamp-2 text-sm font-semibold">{s.title}</span>
                <span className="text-xs text-slate">{s.place}{s.date && ` · ${new Date(s.date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" })}`}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-xl bg-white/10 py-2">
      <p className="font-display text-2xl font-extrabold">{value}</p>
      <p className="text-xs text-white/80">{label}</p>
    </div>
  );
}
