"use client";

import { ArrowLeft, Bell, BookOpen, CalendarDays, Clapperboard, Home, MessageCircle, QrCode, Search, ShieldCheck, User, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { CallProvider } from "@/components/Calls";
import { ComeFollowMePopup } from "@/components/ComeFollowMe";
import { ChatDockProvider, MessengerMenu } from "@/components/ChatDock";
import { Logo } from "@/components/Logo";

import { type Key, useT } from "@/lib/i18n";
import { hasLeaderTools } from "@/lib/roles";
import { useBadges } from "@/lib/useBadges";

import { useAuth } from "./Providers";
import { Avatar, Spinner } from "./ui";

const TABS: { href: string; label: Key; Icon: typeof Home }[] = [
  { href: "/", label: "home", Icon: Home },
  { href: "/events", label: "events", Icon: CalendarDays },
  { href: "/reels", label: "reels", Icon: Clapperboard },
  { href: "/learn", label: "learn", Icon: BookOpen },
  { href: "/groups", label: "groups", Icon: Users },
];

const WIDE = ["/", "/events", "/groups", "/leader", "/learn", "/leader/analytics", "/career", "/mentors"];

const BAR_ICON = "grid size-11 place-items-center rounded-xl text-white/90 transition-colors hover:bg-white/10 hover:text-white max-[380px]:size-10";

/** Unread count on a navy bar icon: orange with navy figures. */
function Count({ n }: { n?: number }) {
  if (!n) return null;
  return <span className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1 text-[11px] font-bold text-on-accent ring-2 ring-bar tabular-nums">{n > 9 ? "9+" : n}</span>;
}

/** Signed-in area: redirects to login/onboarding, then shows the navy app bar, the sidebar (desktop) or bottom tabs (phone). */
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

  // Every page below a main tab gets a back arrow; with no history (opened from a link) it goes up one level.
  const showBack = !TABS.some((tab) => tab.href === path);
  const goBack = () => (window.history.length > 1 ? router.back() : router.push(path.replace(/\/[^/]+\/?$/, "") || "/"));

  const side: typeof TABS = [
    TABS[0],
    TABS[1],
    { href: "/qr", label: "myQr", Icon: QrCode },
    ...TABS.slice(2),
    { href: "/messages", label: "messages", Icon: MessageCircle },
    { href: "/notifications", label: "notifications", Icon: Bell },
    { href: "/profile", label: "me", Icon: User },
    ...(hasLeaderTools(me) ? [{ href: "/leader", label: "leaderTools" as const, Icon: ShieldCheck }] : []),
  ];

  return (
    <CallProvider>
    <ChatDockProvider unread={badges.messages} loaded={badges.loaded}>
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 bg-bar text-white">
        <div className="mx-auto flex h-14 max-w-[1680px] items-center justify-between gap-2 px-3 sm:px-5 md:h-16">
          <div className="flex items-center gap-1 md:w-60 md:shrink-0">
            {showBack && <button type="button" onClick={goBack} className={BAR_ICON + " -ml-1"} aria-label="Go back"><ArrowLeft className="size-5" aria-hidden /></button>}
            <Link href="/" aria-label="Mingle Bible home" className="rounded-lg"><Logo onDark width={112} height={49} priority className={`${showBack ? "!w-[88px]" : "max-[380px]:!w-[92px]"} md:!w-[128px]`} /></Link>
          </div>
          <form action="/search" role="search" className="relative hidden max-w-xl flex-1 md:block">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-white/70" aria-hidden />
            <input name="q" type="search" placeholder="Search people, events, groups and posts" aria-label="Search Mingle Bible"
              className="peer block min-h-10 w-full rounded-xl border border-white/15 bg-white/10 pl-10 pr-4 text-sm text-white placeholder:text-white/65 transition-colors hover:bg-white/15 focus:border-white focus:bg-white focus:text-ink focus:placeholder:text-slate focus:outline-none" />
          </form>
          <div className="flex items-center gap-0.5 md:gap-1">
            <Link href="/qr" className={BAR_ICON + " md:hidden"} aria-label={t("myQr")}><QrCode className="size-5" aria-hidden /></Link>
            <Link href="/search" className={BAR_ICON + " md:hidden"} aria-label="Search"><Search className="size-5" aria-hidden /></Link>
            <MessengerMenu count={unread["/messages"]} label={t("messages")} className="hidden md:block" />
            <Link href="/messages" className={BAR_ICON + " relative md:hidden"} aria-label={t("messages")}>
              <MessageCircle className="size-5" aria-hidden />
              <Count n={unread["/messages"]} />
            </Link>
            <Link href="/notifications" className={BAR_ICON + " relative"} aria-label={t("notifications")}>
              <Bell className="size-5" aria-hidden />
              <Count n={unread["/notifications"]} />
            </Link>
            <Link href="/profile" className={BAR_ICON + " ml-0.5"} aria-label={t("myProfile")}>
              <Avatar name={me.display_name || me.first_name} photo={me.photo} size={32} />
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto min-h-[calc(100dvh-3.5rem)] max-w-[1680px] md:flex md:min-h-[calc(100dvh-4rem)]">
        <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-60 shrink-0 overflow-y-auto px-3 py-5 md:block">
          <nav aria-label="Main">
            <ul className="space-y-0.5">
              {side.map(({ href, label, Icon }) => {
                const on = active(href);
                return (
                  <li key={href}>
                    <Link href={href} aria-current={on ? "page" : undefined}
                      className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold transition-colors ${on ? "surface-card text-ink" : "text-slate hover:bg-mist hover:text-ink"}`}>
                      <Icon className={`size-5 shrink-0 ${on ? "text-orange" : ""}`} strokeWidth={on ? 2.4 : 2} aria-hidden />
                      <span className="flex-1">{t(label)}</span>
                      {!!unread[href] && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1.5 text-xs font-bold text-on-accent tabular-nums">{unread[href] > 99 ? "99+" : unread[href]}<span className="sr-only"> new</span></span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </aside>

        <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-28 pt-5 sm:px-5 md:px-8 md:pb-12 md:pt-7">
          <div className={WIDE.includes(path) ? "" : "mx-auto max-w-3xl"}>{children}</div>
        </main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {TABS.map(({ href, label, Icon }) => {
            const on = active(href);
            return (
              <li key={href}>
                <Link href={href} aria-current={on ? "page" : undefined}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors ${on ? "text-orange-deep" : "text-slate hover:text-ink"}`}>
                  <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${on ? "bg-orange/15 text-orange" : ""}`}>
                    <Icon className="size-[21px]" strokeWidth={on ? 2.4 : 2} aria-hidden />
                  </span>
                  {t(label)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
    <ComeFollowMePopup />
    </ChatDockProvider>
    </CallProvider>
  );
}
