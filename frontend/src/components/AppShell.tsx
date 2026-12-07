"use client";

import { Bell, BookOpen, CalendarDays, Home, MessageCircle, QrCode, Search, ShieldCheck, User, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { ChatDockProvider, MessengerMenu } from "@/components/ChatDock";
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

const WIDE = ["/", "/events", "/groups", "/leader", "/learn", "/leader/analytics", "/career", "/mentors"];

/** Signed-in area: redirects to login/onboarding, then shows the navy top bar and bottom tabs. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, ready } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const t = useT();
  const badges = useBadges(!!me?.onboarded);
  const unread: Record<string, number> = { "/messages": badges.messages + badges.requests, "/notifications": badges.notifications };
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
    <ChatDockProvider unread={badges.messages} loaded={badges.loaded}>
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 flex min-h-16 items-center justify-between border-b border-line bg-surface px-3 sm:px-5">
        <div className="flex w-auto items-center md:w-64 md:shrink-0">
          <Link href="/" aria-label="Mingle Bible home"><Logo width={112} height={49} priority className="max-[380px]:!w-[88px] md:!w-[136px]" /></Link>
        </div>
        <div className="hidden max-w-xl flex-1 px-8 md:block">
          <form action="/search" role="search" className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate" aria-hidden />
            <input name="q" type="search" placeholder="Search people, events, groups and posts" aria-label="Search Mingle Bible"
              className="block min-h-10 w-full rounded-full border border-line bg-canvas px-11 pr-4 text-sm text-ink placeholder:text-slate focus:border-orange focus:outline-none focus:ring-0 focus-visible:outline-none" />
          </form>
        </div>
        <div className="flex items-center gap-0.5 md:gap-1">
          <ThemeToggle className="max-[380px]:hidden" />
          <Link href="/search" className="grid size-11 place-items-center rounded-full text-ink hover:bg-mist max-[380px]:size-9 md:hidden" aria-label="Search"><Search className="size-5" aria-hidden /></Link>
          <MessengerMenu count={unread["/messages"]} label={t("messages")} className="hidden md:block" />
          <Link href="/messages" className="relative grid size-11 md:hidden place-items-center rounded-full text-ink hover:bg-mist max-[380px]:size-9" aria-label={t("messages")}>
            <MessageCircle className="size-5" aria-hidden />
            {!!unread["/messages"] && <span className="absolute right-0 top-0 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">{unread["/messages"] > 9 ? "9+" : unread["/messages"]}</span>}
          </Link>
          <Link href="/notifications" className="relative grid size-11 place-items-center rounded-full text-ink hover:bg-mist max-[380px]:size-9" aria-label={t("notifications")}>
            <Bell className="size-5" aria-hidden />
            {!!unread["/notifications"] && <span className="absolute right-0 top-0 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">{unread["/notifications"] > 9 ? "9+" : unread["/notifications"]}</span>}
          </Link>
          <Link href="/profile" className="grid size-11 place-items-center rounded-full hover:bg-mist max-[380px]:size-9" aria-label={t("myProfile")}>
            <Avatar name={me.display_name || me.first_name} photo={me.photo} size={34} />
          </Link>
        </div>
      </header>

      <div className="mx-auto min-h-[calc(100dvh-4rem)] max-w-[1680px] md:flex">
        <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-64 shrink-0 border-r border-line bg-canvas px-4 py-5 md:block">
          <nav aria-label="Main">
            <ul className="space-y-1">
              {side.map(({ href, label, Icon }) => (
                <li key={href}>
                  <Link href={href} aria-current={active(href) ? "page" : undefined}
                    className={`flex min-h-11 items-center gap-3 rounded-lg border-l-[3px] px-3 font-semibold transition-colors ${active(href) ? "border-orange bg-surface text-ink" : "border-transparent text-slate hover:bg-surface hover:text-ink"}`}>
                    <Icon className="size-5" aria-hidden /> <span className="flex-1">{t(label)}</span>
                    {!!unread[href] && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">{unread[href] > 99 ? "99+" : unread[href]}<span className="sr-only"> new</span></span>}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <main className="mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-[1240px] flex-1 px-3 pb-36 pt-4 sm:px-5 md:px-8 md:pb-10 md:pt-6">
          <div className={WIDE.includes(path) ? "" : "mx-auto max-w-3xl"}>{children}</div>
        </main>
      </div>

      {/* Floating mobile dock with room around every edge and above the safe area. */}
      <nav aria-label="Main" className="glass-rail fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-[440px] rounded-[24px] p-1.5 shadow-[0_12px_36px_-16px_rgb(0_0_0_/_0.8)] md:hidden">
        <ul className="grid grid-cols-5">
          {TABS.map(({ href, label, Icon, center }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={active(href) ? "page" : undefined}
                className={`relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition-colors ${active(href) ? "text-orange-deep" : "text-slate hover:text-ink"}`}
              >
                {center ? (
                  <span className="-mt-8 mb-0.5 grid size-[58px] place-items-center rounded-[21px] bg-gradient-to-br from-[#89b8ff] via-orange to-[#0058d6] text-on-accent shadow-[0_12px_28px_-12px_rgb(66_144_255_/_0.9)] ring-[5px] ring-canvas">
                    <Icon className="size-6" aria-hidden />
                  </span>
                ) : (
                  <>
                    {active(href) && <span className="absolute top-1 h-1 w-1 rounded-full bg-orange" aria-hidden />}
                    <Icon className="size-[21px]" aria-hidden />
                  </>
                )}
                {t(label)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
    </ChatDockProvider>
  );
}
