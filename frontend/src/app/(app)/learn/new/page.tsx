"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";

import { CourseForm } from "@/components/CourseForm";
import { PageTitle } from "@/components/ui";

export default function NewCoursePage() {
  return (
    <div className="space-y-4">
      <Link href="/learn" className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-semibold text-slate hover:bg-mist hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> Learn
      </Link>
      <PageTitle>New class</PageTitle>
      <CourseForm />
    </div>
  );
}
