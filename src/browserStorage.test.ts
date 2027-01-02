import { describe, expect, it } from "vitest";
import { readBrowserStorageItem } from "./browserStorage";

describe("browser storage access", () => {
  it("returns null when storage access throws", () => {
    const blocked = { getItem: () => { throw new Error("storage access denied"); } };
    expect(readBrowserStorageItem("key", blocked)).toBeNull();
  });

  it("returns the stored value when storage is available", () => {
    const storage = { getItem: (key: string) => key === "key" ? "saved" : null };
    expect(readBrowserStorageItem("key", storage)).toBe("saved");
  });

  it("returns null for a missing key", () => {
    const storage = { getItem: () => null };
    expect(readBrowserStorageItem("missing", storage)).toBeNull();
  });
});
