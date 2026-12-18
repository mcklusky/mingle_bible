import { api } from "@/lib/api";

/** This week's Come Follow Me lesson. The server reads it from the Church's site, so new years appear on their own. */
export type CfmWeek = { week: number; start: string; end: string; title: string; reading: string; url: string; upcoming: boolean };

export const HANDBOOK_URL = "https://www.churchofjesuschrist.org/study/manual/general-handbook?lang=eng";
export const PREACH_MY_GOSPEL_URL = "https://www.churchofjesuschrist.org/study/manual/preach-my-gospel-2023?lang=eng";

/** Today's date on this phone, as YYYY-MM-DD. */
export const localDay = (d = new Date()) => d.toLocaleDateString("en-CA");

/** null when nothing is published (or the server can't be reached). */
export const cfmWeek = () => api<{ week: CfmWeek | null }>("/api/come-follow-me/").then((r) => r.week).catch(() => null);

/** "28 Dec – 3 Jan" */
export function weekDates(w: CfmWeek) {
  const f = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return `${f(w.start)} – ${f(w.end)}`;
}
