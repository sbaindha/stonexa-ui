import { describe, expect, it } from "vitest";
import { appendWorkerReport } from "./workerReports";

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe("appendWorkerReport", () => {
  it("appends a trimmed report and preserves previous entries", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-reports-v1", JSON.stringify([{ text: "Existing issue", at: "2027-01-01T00:00:00.000Z" }]));
    expect(appendWorkerReport(storage, "  Blade vibration  ", "2027-01-02T10:00:00.000Z")).toBe(2);
    expect(JSON.parse(storage.getItem("stonexa-reports-v1") ?? "[]")).toEqual([
      { text: "Existing issue", at: "2027-01-01T00:00:00.000Z" },
      { text: "Blade vibration", at: "2027-01-02T10:00:00.000Z" },
    ]);
  });

  it("rejects empty reports", () => {
    expect(() => appendWorkerReport(new MemoryStorage(), "  ")).toThrow(/required/i);
  });

  it("preserves malformed stored data instead of overwriting it", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-reports-v1", "{broken");
    expect(() => appendWorkerReport(storage, "Machine issue")).toThrow(/malformed/i);
    expect(storage.getItem("stonexa-reports-v1")).toBe("{broken");
  });

  it("rejects invalid report rows instead of dropping them", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-reports-v1", JSON.stringify([{ text: "Old issue" }]));
    expect(() => appendWorkerReport(storage, "New issue")).toThrow(/invalid record/i);
    expect(JSON.parse(storage.getItem("stonexa-reports-v1") ?? "null")).toEqual([{ text: "Old issue" }]);
  });

  it("reports storage write failures", () => {
    const storage = { getItem: () => "[]", setItem: () => { throw new Error("quota"); } };
    expect(() => appendWorkerReport(storage, "Machine issue")).toThrow(/could not be saved/i);
  });
});
