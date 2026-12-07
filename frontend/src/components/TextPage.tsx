import Link from "next/link";

/** Plain reading page for guidelines and legal text. */
export function TextPage({ title, draft, children }: { title: string; draft?: boolean; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-8 text-slate [&_h2]:mt-6 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-navy [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
      <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-navy">← Mingle Bible</Link>
      <h1 className="mt-2 font-display text-3xl font-extrabold text-navy">{title}</h1>
      {draft && (
        <p role="note" className="rounded-2xl bg-orange/10 p-4 text-sm text-orange-deep ring-1 ring-orange/30">
          Draft for the pilot. This text has not had a legal review yet and will change before public launch.
        </p>
      )}
      {children}
    </main>
  );
}
