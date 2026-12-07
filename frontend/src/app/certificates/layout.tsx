import { Suspense } from "react";

import { Spinner } from "@/components/ui";

export const metadata = { title: "Certificate · Mingle Bible" };

export default function CertificateLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<Spinner />}>{children}</Suspense>;
}
