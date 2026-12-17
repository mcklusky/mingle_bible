"use client";

import { MessageCircle, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { ChatThread } from "@/components/ChatThread";
import { Avatar, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { ConversationRow, Person } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";

const MAX_OPEN = 3; // like Facebook: a few windows, the oldest closes when another opens
const WIDE = "(min-width: 768px)"; // same breakpoint as the sidebar; phones keep full-screen chats

type OpenChat = { user: Person; min: boolean };
const DockContext = createContext<{ openChat: (user: Person) => void }>({ openChat: () => {} });
export const useChatDock = () => useContext(DockContext);

/**
 * Facebook-style chat windows docked bottom-right on wide screens. They survive navigation because the
 * provider lives in the app shell. When the unread count rises, the newest unread chat pops open.
 */
export function ChatDockProvider({ unread, loaded, children }: { unread: number; loaded: boolean; children: React.ReactNode }) {
  const [chats, setChats] = useState<OpenChat[]>([]);
  const router = useRouter();
  const path = usePathname();

  const show = useCallback((user: Person) => {
    setChats((cs) => [{ user, min: false }, ...cs.filter((c) => c.user.id !== user.id)].slice(0, MAX_OPEN));
  }, []);
  const openChat = useCallback((user: Person) => {
    if (window.matchMedia(WIDE).matches) show(user);
    else router.push(`/messages/${user.id}`);
  }, [router, show]);

  const previous = useRef<number | null>(null);
  useEffect(() => {
    if (!loaded) return;
    const before = previous.current;
    previous.current = unread;
    // Only on a rise after the first count, so opening the app doesn't throw windows at you.
    if (before === null || unread <= before || !window.matchMedia(WIDE).matches || path.startsWith("/messages")) return;
    api<ConversationRow[]>("/api/conversations/").then((rows) => {
      const fresh = rows.find((r) => r.unread > 0);
      if (fresh) show(fresh.user);
    }, () => {});
  }, [unread, loaded, path, show]);

  const set = (id: string, change: Partial<OpenChat> | null) =>
    setChats((cs) => (change ? cs.map((c) => (c.user.id === id ? { ...c, ...change } : c)) : cs.filter((c) => c.user.id !== id)));

  const visible = chats.filter((c) => path !== `/messages/${c.user.id}`);
  return (
    <DockContext.Provider value={{ openChat }}>
      {children}
      {!!visible.length && (
        <div className="fixed bottom-0 right-4 z-40 hidden flex-row-reverse items-end gap-3 md:flex" aria-label="Open chats">
          {visible.map(({ user, min }) => min ? (
            <div key={user.id} className="flex w-60 items-center gap-1 rounded-t-2xl bg-surface py-1 pl-1 pr-1 shadow-card ring-1 ring-line">
              <button type="button" onClick={() => set(user.id, { min: false })} className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg px-1 text-left hover:bg-mist">
                <Avatar name={user.display_name} photo={user.photo} size={28} />
                <span className="truncate text-sm font-bold">{user.display_name}</span>
              </button>
              <button type="button" onClick={() => set(user.id, null)} aria-label={`Close chat with ${user.display_name}`} className="grid size-9 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink"><X className="size-4" /></button>
            </div>
          ) : (
            <ChatThread key={user.id} userId={user.id} variant="dock" onClose={() => set(user.id, null)} onMinimize={() => set(user.id, { min: true })} />
          ))}
        </div>
      )}
    </DockContext.Provider>
  );
}

/** Top-bar Messages button on wide screens: a dropdown of recent chats, like Facebook's Messenger menu. */
export function MessengerMenu({ count, label, className = "" }: { count: number; label: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const { openChat } = useChatDock();
  const box = useRef<HTMLDivElement>(null);
  const list = useLoad<ConversationRow[]>(open ? "conversations" : null, () => api("/api/conversations/"));
  const { reload } = list;

  useEffect(() => {
    if (!open) return;
    reload(); // fresh list each time the menu opens
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open, reload]);

  return (
    <div ref={box} className={`relative ${className}`}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="true" aria-label={label}
        className={`relative grid size-11 place-items-center rounded-xl transition-colors hover:bg-white/10 ${open ? "bg-white/15 text-white" : "text-white/90"}`}>
        <MessageCircle className="size-5" aria-hidden />
        {!!count && <span className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1 text-[11px] font-bold text-on-accent ring-2 ring-bar tabular-nums">{count > 9 ? "9+" : count}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-[22rem] overflow-hidden rounded-2xl bg-surface shadow-[0_16px_40px_-16px_rgb(10_36_99_/_0.35)] text-ink ring-1 ring-line">
          <p className="px-4 pb-1 pt-3 font-display text-xl font-extrabold">Chats</p>
          <div className="max-h-[60vh] overflow-y-auto p-2">
            {list.loading && !list.data ? <Spinner /> : !list.data?.length ? (
              <p className="p-3 text-sm text-slate">{list.error ? "Couldn't load your chats." : "No chats yet. Connect with someone, then say hello."}</p>
            ) : (
              <ul>
                {list.data.map((c) => (
                  <li key={c.user.id}>
                    <button type="button" onClick={() => { openChat(c.user); setOpen(false); }}
                      className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-mist">
                      <Avatar name={c.user.display_name} photo={c.user.photo} size={44} />
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate ${c.unread ? "font-extrabold" : "font-semibold"}`}>{c.user.display_name}</span>
                        <span className={`block truncate text-sm ${c.unread ? "font-semibold text-ink" : "text-slate"}`}>
                          {c.last ? `${c.last.hidden ? "Message removed" : `${c.last.mine ? "You: " : ""}${c.last.text || (c.last.audio ? "🎤 Voice note" : c.last.video_state ? "🎬 Video" : c.last.image ? "📷 Photo" : "")}`} · ${timeAgo(c.last.created_at)}` : ""}
                        </span>
                      </span>
                      {c.unread > 0 && <span className="size-3 shrink-0 rounded-full bg-orange" aria-label={`${c.unread} unread`} />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Link href="/messages" onClick={() => setOpen(false)} className="block border-t border-line py-3 text-center text-sm font-semibold text-orange-deep hover:bg-mist">See all in Messages</Link>
        </div>
      )}
    </div>
  );
}
