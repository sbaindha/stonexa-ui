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
  it("rejects malformed Bank Reconciliation rows without replacing current data", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-bank-reconciliation-v1", JSON.stringify([{ id: "BANK-1", date: "2027-01-01", description: "Opening", amount: 100, reference: "", matched: "" }]));
    const backup = JSON.stringify({
      format: "stonexa-local-backup", version: 1, exportedAt: "2027-01-02",
      data: { "stonexa-bank-reconciliation-v1": JSON.stringify([{ id: "BANK-2", date: "invalid", description: "Deposit", amount: 100, reference: "", matched: "" }]) },
    });
    const result = restoreLocalBackup(backup, storage);
    expect(result.ok).toBe(false);
    expect(storage.getItem("stonexa-bank-reconciliation-v1")).toContain("BANK-1");
  });
  it("rejects malformed Payment Approval rows without replacing current data", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-approvals-v1", JSON.stringify([{ id: "APP-1", type: "PAYMENT", entity: "Supplier", detail: "Bill", status: "pending", at: "2027-01-02T00:00:00.000Z" }]));
    const backup = JSON.stringify({
      format: "stonexa-local-backup", version: 1, exportedAt: "2027-01-02",
      data: { "stonexa-approvals-v1": JSON.stringify([{ id: "APP-2", type: "PAYMENT", entity: "Supplier", detail: "Bill", status: "pending" }]) },
    });
    const result = restoreLocalBackup(backup, storage);
    expect(result.ok).toBe(false);
    expect(storage.getItem("stonexa-approvals-v1")).toContain("APP-1");
  });
  it("rejects malformed General Purchase rows without replacing current data", () => {
    const storage = new MemoryStorage();
    const date = new Date();
    const today = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    storage.setItem("stonexa-general-purchases-v1", JSON.stringify([{ id: "GP-1", date: today, supplier: "ABC", billNo: "", category: "Consumables", item: "Blade", unit: "Nos", quantity: 1, rate: 100, total: 100 }]));
    const backup = JSON.stringify({
      format: "stonexa-local-backup", version: 1, exportedAt: today,
      data: { "stonexa-general-purchases-v1": JSON.stringify([{ id: "GP-2", date: today, supplier: "ABC", billNo: "", category: "Consumables", item: "Blade", unit: "Nos", quantity: "one", rate: 100, total: 100 }]) },
    });
    const result = restoreLocalBackup(backup, storage);
    expect(result.ok).toBe(false);
    expect(storage.getItem("stonexa-general-purchases-v1")).toContain("GP-1");
  });
  it("rejects unbalanced Journal entries before replacing existing data", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-accounting-journal-v1", JSON.stringify([]));
    const backup = JSON.stringify({
      format: "stonexa-local-backup", version: 1, exportedAt: "2027-01-02",
      data: { "stonexa-accounting-journal-v1": JSON.stringify([{
        id: "JV-BAD", sourceId: "SRC-1", sourceModule: "accounting", type: "GENERAL",
        date: "2027-01-02", description: "Unbalanced", createdAt: "2027-01-02T00:00:00.000Z",
        lines: [{ account: "Cash", debit: 100, credit: 0 }, { account: "Expense", debit: 0, credit: 90 }],
      }]) },
    });
    expect(restoreLocalBackup(backup, storage)).toMatchObject({ ok: false, error: expect.stringMatching(/invalid record structure/i) });
    expect(storage.getItem("stonexa-accounting-journal-v1")).toBe("[]");
  });
  it("rejects invalid inventory movement quantities before replacing existing data", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-inventory-movements-v1", JSON.stringify([]));
    const backup = JSON.stringify({
      format: "stonexa-local-backup", version: 1, exportedAt: "2027-01-02",
      data: { "stonexa-inventory-movements-v1": JSON.stringify([{
        id: "MOV-BAD", sourceId: "SRC-1", itemId: "BLK-1", movement: "IN", quantity: -5,
        unit: "TON", reason: "Invalid receipt", createdAt: "2027-01-02T00:00:00.000Z",
      }]) },
    });
    expect(restoreLocalBackup(backup, storage).ok).toBe(false);
    expect(storage.getItem("stonexa-inventory-movements-v1")).toBe("[]");
  });
  it("rejects malformed module ledger rows before replacing existing data", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-module-ledger-v1", JSON.stringify([["keep"]]));
    const backup = JSON.stringify({
      format: "stonexa-local-backup", version: 1, exportedAt: "2027-01-02",
      data: { "stonexa-module-ledger-v1": JSON.stringify([["valid"], ["invalid", 42]]) },
    });
    expect(restoreLocalBackup(backup, storage).ok).toBe(false);
    expect(storage.getItem("stonexa-module-ledger-v1")).toContain("keep");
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
