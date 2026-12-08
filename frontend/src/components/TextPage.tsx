import Link from "next/link";

import { Logo } from "@/components/Logo";

/** Plain reading page for guidelines and legal text. */
export function TextPage({ title, draft, children }: { title: string; draft?: boolean; children: React.ReactNode }) {
  return (
    <>
    <header className="bg-bar">
      <div className="mx-auto flex h-14 max-w-2xl items-center px-5">
        <Link href="/" aria-label="Mingle Bible home"><Logo onDark width={100} height={44} /></Link>
      </div>
    </header>
    <main className="mx-auto max-w-2xl px-5 pb-12 pt-8 leading-relaxed text-slate [&_h2]:mt-6 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-ink [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
      <h1 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] text-ink sm:text-[2rem]">{title}</h1>
      {draft && (
        <p role="note" className="mt-4 rounded-xl bg-orange/10 p-4 text-sm text-ink ring-1 ring-orange/30">
          Draft for the pilot. This text has not had a legal review yet and will change before public launch.
        </p>
      )}
      {children}
    </main>
    </>
  );
}
