"use client";

import { EventForm } from "@/components/EventForm";
import { PageTitle } from "@/components/ui";

export default function NewEventPage() {
  return (
    <div>
      <PageTitle>New event</PageTitle>
      <EventForm />
    </div>
  );
}
