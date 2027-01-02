import { describe, expect, it } from "vitest";
import { createLocalBackup, restoreLocalBackup } from "./storageBackup";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}

describe("frontend local backup", () => {
  it("exports STONEXA data but excludes the login session", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-module-sales-v1", JSON.stringify([["SO-1"]]));
    storage.setItem("stonexa-session-v1", JSON.stringify({ loggedIn: true }));
    storage.setItem("other-app-key", "ignored");
    const backup = createLocalBackup(storage, "2026-12-29T00:00:00.000Z");
    expect(Object.keys(backup.data)).toEqual(["stonexa-module-sales-v1"]);
  });
  it("restores validated data and preserves the current login session", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-session-v1", JSON.stringify({ loggedIn: true }));
    storage.setItem("stonexa-module-old-v1", JSON.stringify([["old"]]));
    const backup = JSON.stringify({ format: "stonexa-local-backup", version: 1, exportedAt: "2026-12-29", data: { "stonexa-module-new-v1": JSON.stringify([["new"]]) } });
    expect(restoreLocalBackup(backup, storage)).toMatchObject({ ok: true, restored: 1 });
    expect(storage.getItem("stonexa-session-v1")).toContain("true");
    expect(storage.getItem("stonexa-module-old-v1")).toBeNull();
    expect(storage.getItem("stonexa-module-new-v1")).toContain("new");
  });
  it("preserves quarantined raw backup values during restore", () => {
    const storage = new MemoryStorage();
    const payload = JSON.stringify({ format: "stonexa-local-backup", version: 1, exportedAt: "2026-12-29", data: { "stonexa-module-x.corrupt-backup": "not-json" } });
    expect(restoreLocalBackup(payload, storage).ok).toBe(true);
    expect(storage.getItem("stonexa-module-x.corrupt-backup")).toBe("not-json");
  });
  it("rejects valid JSON with an invalid Chart of Accounts schema before replacing data", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-chart-of-accounts-v1", JSON.stringify([{ code: "1000", name: "Cash", group: "Asset", opening: 0, active: true }]));
    const backup = JSON.stringify({
      format: "stonexa-local-backup", version: 1, exportedAt: "2027-01-02",
      data: { "stonexa-chart-of-accounts-v1": JSON.stringify([{ code: "1000", name: "Cash", group: "Unknown", opening: 0, active: true }]) },
    });
    const result = restoreLocalBackup(backup, storage);
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/invalid record structure/i);
    expect(storage.getItem("stonexa-chart-of-accounts-v1")).toContain("Cash");
    expect(storage.getItem("stonexa-chart-of-accounts-v1")).not.toContain("Unknown");
  });
  it("rejects non-list values for known record-list keys", () => {
    const storage = new MemoryStorage();
    const backup = JSON.stringify({
      format: "stonexa-local-backup", version: 1, exportedAt: "2027-01-02",
      data: { "stonexa-general-purchases-v1": JSON.stringify({ id: "GP-1" }) },
    });
    expect(restoreLocalBackup(backup, storage).ok).toBe(false);
    expect(storage.getItem("stonexa-general-purchases-v1")).toBeNull();
  });
  it("rejects unsupported and corrupted backup data without replacing storage", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-module-sales-v1", JSON.stringify([["keep"]]));
    const result = restoreLocalBackup(JSON.stringify({ format: "other", version: 1, data: {} }), storage);
    expect(result.ok).toBe(false);
    expect(storage.getItem("stonexa-module-sales-v1")).toContain("keep");
  });
});

// v2 integrity metadata detects accidental edits before any local data is replaced.
describe('backup integrity metadata', () => {
  it('round-trips a checksummed v2 backup', () => {
    const storage = new MemoryStorage(); storage.setItem('stonexa-module-sales-v1', JSON.stringify([['SO-2']]));
    const backup = createLocalBackup(storage);
    expect(backup.version).toBe(2); expect(backup.checksum).toMatch(/^[0-9a-f]{8}$/);
    const target = new MemoryStorage(); expect(restoreLocalBackup(JSON.stringify(backup), target).ok).toBe(true);
  });
  it('rejects a modified v2 payload without touching existing records', () => {
    const source = new MemoryStorage(); source.setItem('stonexa-module-sales-v1', JSON.stringify([['SO-3']]));
    const backup = createLocalBackup(source); backup.data['stonexa-module-sales-v1'] = JSON.stringify([['tampered']]);
    const target = new MemoryStorage(); target.setItem('stonexa-module-sales-v1', JSON.stringify([['keep']]));
    const result = restoreLocalBackup(JSON.stringify(backup), target);
    expect(result.ok).toBe(false); expect(result.error).toMatch(/integrity check failed/i);
    expect(target.getItem('stonexa-module-sales-v1')).toContain('keep');
  });
});
