"use client";

import { BookOpen, ExternalLink, MessageCircle, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { type CfmWeek, cfmWeek, HANDBOOK_URL, localDay, PREACH_MY_GOSPEL_URL, weekDates } from "@/lib/comeFollowMe";

const SHOWN_KEY = "mb.cfm.shown";
const FROM_HOUR = 6;
const SUNDAY_HOUR = 8; // a second reminder before church

/** Which reminder is due now: one a day from 6 am, plus a second on Sunday from 8 am. null before 6 am. */
function slot(now = new Date()) {
  if (now.getHours() < FROM_HOUR) return null;
  const day = localDay(now);
  return now.getDay() === 0 && now.getHours() >= SUNDAY_HOUR ? `${day}-sunday` : day;
}

function Lesson({ w }: { w: CfmWeek }) {
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-wide text-orange">
        Come Follow Me · {w.upcoming ? "Starts" : "This week"} {weekDates(w)}
      </p>
      <h2 className="mt-1 font-display text-xl font-bold leading-snug">{w.title}</h2>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-white/85"><BookOpen className="size-4 shrink-0" aria-hidden /> {w.reading}</p>
    </>
  );
}

/** This week's lesson, on the Learn page. */
export function ComeFollowMeCard() {
  const [w, setW] = useState<CfmWeek | null>(null);
  useEffect(() => { void cfmWeek().then(setW); }, []);
  if (!w) return null;
  return (
    <section className="rounded-[var(--radius-card)] bg-navy p-4 text-white">
      <Lesson w={w} />
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={w.url} target="_blank" rel="noopener" className="flex min-h-11 items-center gap-2 rounded-xl bg-orange px-4 font-semibold text-white hover:bg-orange-deep">
          Read the lesson <ExternalLink className="size-4" aria-hidden />
        </a>
        <Link href="/study" className="flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 font-semibold hover:bg-white/20">
          <MessageCircle className="size-4" aria-hidden /> Discuss
        </Link>
      </div>
    </section>
  );
}

/** Links to Church books on the Church's own site, which always shows the latest edition. */
export function ChurchBookLinks() {
  return (
    <>
      {[["General Handbook", HANDBOOK_URL], ["Preach My Gospel", PREACH_MY_GOSPEL_URL]].map(([name, url]) => (
        <a key={name} href={url} target="_blank" rel="noopener"
          className="flex min-h-11 items-center justify-between rounded-[var(--radius-card)] bg-surface px-4 py-3 font-semibold ring-1 ring-line hover:ring-slate/40">
          <span className="flex items-center gap-2"><BookOpen className="size-5 text-orange-deep" aria-hidden /> {name}</span>
          <ExternalLink className="size-4 text-slate" aria-hidden />
        </a>
      ))}
    </>
  );
}

/** Once a day from 6 am (phone time), and again on Sunday from 8 am, a pop-up with this week's lesson.
 *  Closing it hides it until the next reminder. */
export function ComeFollowMePopup() {
  const [w, setW] = useState<CfmWeek | null>(null);
  const asked = useRef<string | null>(null); // the reminder already fetched for, so the minute timer doesn't refetch

  useEffect(() => {
    const check = () => {
      const due = slot();
      if (document.hidden || !due || localStorage.getItem(SHOWN_KEY) === due || asked.current === due) return;
      asked.current = due;
      void cfmWeek().then((week) => { if (week) setW(week); else asked.current = null; });
    };
    const t = setTimeout(check, 1500); // let the page settle first
    const every = setInterval(check, 60_000); // the app may be open when 8 am Sunday comes
    document.addEventListener("visibilitychange", check);
    return () => { clearTimeout(t); clearInterval(every); document.removeEventListener("visibilitychange", check); };
  }, []);

  if (!w) return null;
  const close = () => { localStorage.setItem(SHOWN_KEY, slot() ?? localDay()); setW(null); };
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-4 sm:items-center" onClick={close}>
      <div role="dialog" aria-modal="true" aria-label="This week's Come Follow Me lesson" onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-2xl bg-navy p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-white shadow-2xl">
        <button type="button" onClick={close} aria-label="Close" className="absolute right-2 top-2 grid size-11 place-items-center rounded-full hover:bg-white/10">
          <X className="size-5" aria-hidden />
        </button>
        <div className="pr-10"><Lesson w={w} /></div>
        <div className="mt-4 grid gap-2">
          <a href={w.url} target="_blank" rel="noopener" onClick={close}
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-orange font-semibold text-white hover:bg-orange-deep">
            Read the lesson <ExternalLink className="size-4" aria-hidden />
          </a>
          <Link href="/study" onClick={close} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white/10 font-semibold hover:bg-white/20">
            <MessageCircle className="size-4" aria-hidden /> Discuss with others
          </Link>
          <button type="button" onClick={close} className="min-h-11 text-sm text-white/75 hover:text-white">Not now</button>
        </div>
      </div>
    </div>
  );
}
