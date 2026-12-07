"use client";

import Image from "next/image";
import { useParams } from "next/navigation";

import { Button, ErrorState, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import type { Certificate } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

/** Public page: anyone with the code can check the certificate is real, and the owner can print it. */
export default function CertificatePage() {
  const { code } = useParams<{ code: string }>();
  const cert = useLoad<Certificate>(`cert-${code}`, () => api(`/api/certificates/${code}/`, { auth: false }));

  if (cert.loading && !cert.data) return <Spinner />;
  if (cert.error) {
    return (
      <main className="theme-light mx-auto min-h-dvh max-w-md p-6">
        <ErrorState error={cert.error} />
      </main>
    );
  }
  const c = cert.data!;
  const issued = new Date(c.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  return (
    <main className="theme-light mx-auto min-h-dvh max-w-3xl space-y-4 p-4 print:p-0">
      <article className="overflow-hidden rounded-[var(--radius-card)] bg-surface text-center shadow-lg ring-8 ring-navy print:shadow-none">
        <div className="bg-navy px-6 py-6">
          <Image src="/logo-white.webp" alt="Mingle Bible" width={180} height={80} className="mx-auto" priority />
        </div>
        <div className="space-y-4 px-6 py-10">
          <p className="text-sm font-bold text-orange-deep">Certificate of completion</p>
          <p className="text-slate">This certifies that</p>
          <h1 className="font-display text-3xl font-extrabold text-ink sm:text-4xl">{c.name}</h1>
          <p className="text-slate">has completed</p>
          <p className="font-display text-2xl font-bold text-ink">{c.course}</p>
          <p className="text-slate">{c.gathering_place} · {issued}</p>
          <p className="pt-4 text-xs text-slate">Certificate code <strong className="font-mono text-ink">{c.code}</strong> · verify at this page&apos;s address</p>
        </div>
        <div className="h-2 bg-orange" />
      </article>
      <div className="print:hidden">
        <Button full variant="navy" onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
    </main>
  );
}
