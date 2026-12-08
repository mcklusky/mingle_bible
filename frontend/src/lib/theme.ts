/** Appearance preference, per device. Light is the default (decision 062). */
export type ThemePref = "dark" | "light" | "system";
export const THEME_KEY = "mb.theme";
const BAR = { dark: "#0E1730", light: "#0A2463" };

export function readTheme(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "dark" || v === "system" ? v : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(pref: ThemePref) {
  const light = pref === "light" || (pref === "system" && !matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = light ? "light" : "dark";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", light ? BAR.light : BAR.dark);
}

export function saveTheme(pref: ThemePref) {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {
    /* private mode: still applies for this visit */
  }
  applyTheme(pref);
}

/** Runs before first paint (inline in <head>) so a dark-mode user never sees a light flash. */
export const THEME_SCRIPT = `(function(){try{var p=localStorage.getItem("${THEME_KEY}");var d=p==="dark"||(p==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";}catch(e){}})();`;
