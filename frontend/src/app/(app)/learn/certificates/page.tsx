"use client";

import { Award } from "lucide-react";
import Link from "next/link";

import { EmptyState, ErrorState, PageTitle, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import type { Certificate } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function MyCertificatesPage() {
  const list = useLoad<Certificate[]>("my-certificates", () => api("/api/me/certificates/"), true);
  return (
    <div className="space-y-4">
      <PageTitle>My certificates</PageTitle>
      {list.loading && !list.data ? (
        <Spinner />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : !list.data?.length ? (
        <EmptyState icon={<Award className="size-8" />} title="No certificates yet" body="Finish a class and your teacher will issue one." />
      ) : (
        <ul className="space-y-2">
          {list.data.map((c) => (
            <li key={c.code}>
              <Link href={`/certificates/${c.code}`} className="flex min-h-14 items-center gap-3 rounded-2xl bg-surface px-4 py-3 hover:ring-2 hover:ring-navy/10">
                <Award className="size-6 text-orange-deep" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.course}</span>
                  <span className="text-sm text-slate">{new Date(c.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
