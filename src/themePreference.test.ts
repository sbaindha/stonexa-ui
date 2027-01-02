import { describe, expect, it } from "vitest";
import { readThemePreference, writeThemePreference } from "./themePreference";

describe("theme preference storage", () => {
  it("reads dark and light preferences", () => {
    const storage = { getItem: (key: string) => key === "stonexa-theme" ? "dark" : null };
    expect(readThemePreference(storage)).toBe("dark");
    expect(readThemePreference({ getItem: () => "light" })).toBe("light");
  });

  it("defaults to light when storage is missing or unavailable", () => {
    expect(readThemePreference({ getItem: () => null })).toBe("light");
    expect(readThemePreference({ getItem: () => { throw new Error("blocked"); } })).toBe("light");
  });

  it("writes the selected preference when storage is available", () => {
    let saved = "";
    expect(writeThemePreference("dark", { setItem: (_key, value) => { saved = value; } })).toBe(true);
    expect(saved).toBe("dark");
  });

  it("keeps the UI usable when writing the preference fails", () => {
    expect(writeThemePreference("dark", { setItem: () => { throw new Error("blocked"); } })).toBe(false);
  });
});
