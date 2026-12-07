"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";

import { CourseForm } from "@/components/CourseForm";
import { PageTitle } from "@/components/ui";

export default function NewCoursePage() {
  return (
    <div className="space-y-4">
      <Link href="/learn" className="inline-flex min-h-11 items-center gap-1 font-semibold text-slate">
        <ChevronLeft className="size-5" aria-hidden /> Learn
      </Link>
      <PageTitle>New class</PageTitle>
      <CourseForm />
    </div>
  );
}
