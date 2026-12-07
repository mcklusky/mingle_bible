"use client";

import { useParams } from "next/navigation";

import { EventForm } from "@/components/EventForm";
import { ErrorState, PageTitle, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import type { Event } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

export default function EditEventPage() {
  const { id } = useParams<{ id: string }>();
  const ev = useLoad<Event>(`ev-${id}`, () => api(`/api/events/${id}/`));
  return (
    <div>
      <PageTitle>Edit event</PageTitle>
      {ev.loading && !ev.data ? <Spinner /> : ev.error ? <ErrorState error={ev.error} onRetry={ev.reload} /> : <EventForm event={ev.data!} />}
    </div>
  );
}
