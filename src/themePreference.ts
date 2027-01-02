export type ThemePreference = "light" | "dark";

const THEME_KEY = "stonexa-theme";

/** Read the saved theme without preventing the app from starting when browser storage is blocked. */
export function readThemePreference(storage?: Pick<Storage, "getItem">): ThemePreference {
  try {
    const target = storage ?? window.localStorage;
    return target.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

/** Persist a theme when possible; the in-memory UI state remains usable when storage is unavailable. */
export function writeThemePreference(theme: ThemePreference, storage?: Pick<Storage, "setItem">): boolean {
  try {
    const target = storage ?? window.localStorage;
    target.setItem(THEME_KEY, theme);
    return true;
  } catch {
    return false;
  }
}
