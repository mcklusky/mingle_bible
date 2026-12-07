"use client";

import { Bell, BookOpen, CalendarDays, Home, MessageCircle, QrCode, Search, ShieldCheck, User, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemePicker";

import { type Key, useT } from "@/lib/i18n";
import { hasLeaderTools } from "@/lib/roles";
import { useBadges } from "@/lib/useBadges";

import { useAuth } from "./Providers";
import { Avatar, Spinner } from "./ui";

const TABS: { href: string; label: Key; Icon: typeof Home; center?: boolean }[] = [
  { href: "/", label: "home", Icon: Home },
  { href: "/events", label: "events", Icon: CalendarDays },
  { href: "/qr", label: "myQr", Icon: QrCode, center: true },
  { href: "/learn", label: "learn", Icon: BookOpen },
  { href: "/groups", label: "groups", Icon: Users },
];

/** Unread count bubble on an icon; announced as part of the link label. */
function Count({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-canvas" aria-hidden>
      {n > 9 ? "9+" : n}
    </span>
  );
}

const WIDE = ["/", "/events", "/groups", "/leader", "/learn", "/leader/analytics", "/career", "/mentors"];

/** Signed-in area: redirects to login/onboarding, then shows the navy top bar and bottom tabs. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, ready } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const t = useT();
  const badges = useBadges(!!me?.onboarded);
  const unread: Record<string, number> = { "/messages": badges.messages + badges.requests, "/notifications": badges.notifications };
  const label = (key: Key, href: string) => (unread[href] ? `${t(key)} (${unread[href]} new)` : t(key));

  useEffect(() => {
    if (!ready) return;
    if (!me) router.replace("/login");
    else if (!me.onboarded) router.replace("/onboarding");
  }, [me, ready, router]);

  if (!me?.onboarded) return <Spinner />;

  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  const side: typeof TABS = [
    ...TABS,
    { href: "/messages", label: "messages", Icon: MessageCircle },
    { href: "/notifications", label: "notifications", Icon: Bell },
    { href: "/profile", label: "me", Icon: User },
    ...(hasLeaderTools(me) ? [{ href: "/leader", label: "leaderTools" as const, Icon: ShieldCheck }] : []),
  ];

  return (
    <div className="min-h-dvh md:flex">
      {/* Tablet and desktop: side navigation instead of the bottom tabs. */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-8 border-r border-line bg-gradient-to-b from-navy/40 via-surface light:from-navy/10 to-canvas px-4 py-6 md:flex">
        <div className="flex items-start justify-between">
        <Link href="/" aria-label="Mingle Bible home" className="px-2">
          <Logo width={140} height={62} priority />
        </Link>
          <ThemeToggle />
        </div>
        <form action="/search" role="search" className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate" aria-hidden />
          <input name="q" type="search" placeholder="Search Mingle Bible" aria-label="Search people, events, groups and posts"
            className="block min-h-11 w-full rounded-full border border-line bg-canvas/70 pl-10 pr-4 text-sm text-ink placeholder:text-slate focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/25" />
        </form>
        <nav aria-label="Main" className="-mt-4">
          <ul className="space-y-1">
            {side.map(({ href, label, Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active(href) ? "page" : undefined}
                  className={`flex min-h-11 items-center gap-3 rounded-full px-4 font-semibold transition ${active(href) ? "bg-orange text-on-accent gloss-accent" : "text-slate hover:bg-mist hover:text-ink"}`}
                >
                  <Icon className="size-5" aria-hidden /> <span className="flex-1">{t(label)}</span>
                  {!!unread[href] && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">{unread[href] > 99 ? "99+" : unread[href]}<span className="sr-only"> new</span></span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col md:max-w-5xl">
        <header className="bar-glass sticky top-0 z-20 flex items-center justify-between border-b border-line px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] md:hidden">
          <Link href="/" aria-label="Mingle Bible home">
            <Logo width={120} height={53} priority />
          </Link>
          <div className="flex items-center">
            <ThemeToggle />
            <Link href="/search" className="grid size-11 place-items-center rounded-full text-ink hover:bg-mist" aria-label="Search">
              <Search className="size-6" aria-hidden />
            </Link>
            <Link href="/messages" className="relative grid size-11 place-items-center rounded-full text-ink hover:bg-mist" aria-label={label("messages", "/messages")}>
              <MessageCircle className="size-6" aria-hidden /><Count n={unread["/messages"]} />
            </Link>
            <Link href="/notifications" className="relative grid size-11 place-items-center rounded-full text-ink hover:bg-mist" aria-label={label("notifications", "/notifications")}>
              <Bell className="size-6" aria-hidden /><Count n={unread["/notifications"]} />
            </Link>
            <Link href="/profile" className="grid size-11 place-items-center rounded-full hover:bg-mist" aria-label={t("myProfile")}>
              <Avatar name={me.display_name || me.first_name} photo={me.photo} size={32} />
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 pb-28 pt-4 md:px-8 md:pb-10 md:pt-8">
          {/* Lists use the full width on desktop; single items and forms stay at a readable width. */}
          <div className={WIDE.includes(path) ? "" : "mx-auto max-w-2xl"}>{children}</div>
        </main>
      </div>

      <nav aria-label="Main" className="bar-glass fixed inset-x-0 bottom-0 z-20 mx-auto max-w-xl border-t border-line pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="grid grid-cols-5">
          {TABS.map(({ href, label, Icon, center }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={active(href) ? "page" : undefined}
                className={`relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors ${active(href) ? "text-orange-deep" : "text-slate hover:text-ink"}`}
              >
                {center ? (
                  <span className="-mt-7 grid size-14 place-items-center rounded-full bg-orange text-on-accent gloss-accent ring-4 ring-canvas">
                    <Icon className="size-7" aria-hidden />
                  </span>
                ) : (
                  <>
                    {active(href) && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-orange" aria-hidden />}
                    <Icon className="size-6" aria-hidden />
                  </>
                )}
                {t(label)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
