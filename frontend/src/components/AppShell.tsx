"use client";

import { Bell, CalendarDays, Home, QrCode, User, Users } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "./Providers";
import { Spinner } from "./ui";

const TABS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/events", label: "Events", Icon: CalendarDays },
  { href: "/qr", label: "My QR", Icon: QrCode, center: true },
  { href: "/groups", label: "Groups", Icon: Users },
  { href: "/profile", label: "Me", Icon: User },
];

/** Signed-in area: redirects to login/onboarding, then shows the navy top bar and bottom tabs. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, ready } = useAuth();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (!ready) return;
    if (!me) router.replace("/login");
    else if (!me.onboarded) router.replace("/onboarding");
  }, [me, ready, router]);

  if (!me?.onboarded) return <Spinner />;

  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-navy px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link href="/" aria-label="Mingle Bible home">
          <Image src="/logo-white.webp" alt="Mingle Bible" width={120} height={53} priority />
        </Link>
        <Link href="/notifications" className="grid size-11 place-items-center rounded-full text-white hover:bg-white/10" aria-label="Notifications">
          <Bell className="size-6" aria-hidden />
        </Link>
      </header>

      <main className="flex-1 px-4 pb-28 pt-4">{children}</main>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-xl border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
        <ul className="grid grid-cols-5">
          {TABS.map(({ href, label, Icon, center }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={active(href) ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${active(href) ? "text-orange-deep" : "text-slate"}`}
              >
                {center ? (
                  <span className={`-mt-7 grid size-14 place-items-center rounded-full bg-orange text-navy shadow-lg ring-4 ring-white`}>
                    <Icon className="size-7" aria-hidden />
                  </span>
                ) : (
                  <Icon className="size-6" aria-hidden />
                )}
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
