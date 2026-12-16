"use client";

import { useAuth } from "@/components/Providers";

export type Lang = "en" | "tw" | "gaa";
export const LANGUAGES: { code: Lang; label: string }[] = [
  { code: "en", label: "English" },
  { code: "tw", label: "Twi" },
  { code: "gaa", label: "Ga" },
];

const en = {
  home: "Home",
  events: "Events",
  myQr: "My QR",
  learn: "Learn",
  groups: "Groups",
  reels: "Reels",
  messages: "Messages",
  notifications: "Notifications",
  me: "Me",
  leaderTools: "Leader tools",
  welcome: "Akwaaba. Here's what's happening.",
  hi: "Hi",
  upcoming: "Your upcoming events",
  seeAll: "See all",
  feed: "Feed",
  myProfile: "My profile",
  saveChanges: "Save changes",
  logOut: "Log out",
  language: "Language",
  sendFeedback: "Send feedback",
};
export type Key = keyof typeof en;

// DRAFT translations: must be checked by native Twi and Ga speakers before launch (docs/decisions.md 028).
// Anything missing or empty falls back to English.
const DICTS: Record<Lang, Partial<Record<Key, string>>> = {
  en,
  tw: {
    home: "Fie",
    events: "Dwumadie",
    myQr: "Me QR",
    learn: "Sua",
    groups: "Akuo",
    messages: "Nkra",
    notifications: "Amanneɛ",
    me: "Me ho",
    leaderTools: "Akannifoɔ nnwinnadeɛ",
    welcome: "Akwaaba. Deɛ ɛrekɔ so ni.",
    hi: "Agoo",
    upcoming: "Wo dwumadie a ɛreba",
    seeAll: "Hwɛ ne nyinaa",
    feed: "Nsɛm",
    myProfile: "Me ho nsɛm",
    saveChanges: "Kora nsakraeɛ no",
    logOut: "Fi mu",
    language: "Kasa",
    sendFeedback: "Ka w'adwene",
  },
  gaa: {
    home: "Shĩa",
    events: "Nifeemɔi",
    myQr: "Mi QR",
    learn: "Kasemɔ",
    groups: "Kui",
    messages: "Shɛɛ saji",
    notifications: "Amaniɛbɔi",
    me: "Mi",
    welcome: "Oobakɛ. Nɔ ni miiya nɔ nɛ.",
    language: "Wiemɔ",
    logOut: "Je kpo",
  },
};

export function translate(lang: Lang, key: Key) {
  return DICTS[lang]?.[key] || en[key];
}

/** t("home") in the signed-in user's language. */
export function useT() {
  const { me } = useAuth();
  const lang = (me?.language ?? "en") as Lang;
  return (key: Key) => translate(lang, key);
}
