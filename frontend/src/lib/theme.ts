/** Appearance preference, per device. Dark is the default (decision 038). */
export type ThemePref = "dark" | "light" | "system";
export const THEME_KEY = "mb.theme";
const BAR = { dark: "#0C1322", light: "#F6F7FB" };

export function readTheme(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "system" ? v : "dark";
  } catch {
    return "dark";
  }
}

export function applyTheme(pref: ThemePref) {
  const light = pref === "light" || (pref === "system" && matchMedia("(prefers-color-scheme: light)").matches);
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

/** Runs before first paint (inline in <head>) so a light-mode user never sees a dark flash. */
export const THEME_SCRIPT = `(function(){try{var p=localStorage.getItem("${THEME_KEY}");var l=p==="light"||(p==="system"&&matchMedia("(prefers-color-scheme: light)").matches);document.documentElement.dataset.theme=l?"light":"dark";}catch(e){}})();`;
