import { Suspense } from "react";

import { AppShell } from "@/components/AppShell";
import { Spinner } from "@/components/ui";

// The signed-in area renders on the device (auth lives in localStorage), so the prerendered shell is just a spinner.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<Spinner />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
