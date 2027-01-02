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


describe("cross-purchase Block Purchase backup uniqueness", () => {
  const wrap = (drafts: unknown[]) => JSON.stringify({
    format: "stonexa-local-backup", version: 1, exportedAt: "2026-12-30",
    data: { "stonexa-block-purchase-drafts-v1": JSON.stringify(drafts) },
  });
  const base = (id: string) => ({
    id, date: "2026-12-30", supplier: "ABC Stones", granite: "Black",
    location: "Quarry", rate: "100", negotiatedBy: "", paymentTerms: "Credit",
    loading: "Supplier", transport: "Factory", notes: "", status: "Draft", blocks: [],
  });
  const bill = (invoiceNo: string, extras: Record<string, unknown> = {}) => ({
    invoiceNo, billDate: "2026-12-30", taxableAmount: "1000", gstRate: "18",
    freight: "0", loadingExpense: "0", royalty: "0", otherExpense: "0", notes: "", ...extras,
  });

  it("rejects duplicate supplier invoice numbers across purchases for the same supplier", () => {
    const storage = new MemoryStorage();
    const drafts = [
      { ...base("PUR-A"), supplierBill: bill("INV-1") },
      { ...base("PUR-B"), supplierBills: [bill(" inv-1 ")] },
    ];
    expect(restoreLocalBackup(wrap(drafts), storage).ok).toBe(false);
  });

  it("rejects duplicate transporter bills across purchases", () => {
    const storage = new MemoryStorage();
    const transporterBill = bill("INV-X", { freightMode: "transporter_bill", freight: "500", transporterName: "Fast Transport", transporterBillNo: "TR-01" });
    const drafts = [
      { ...base("PUR-A"), supplierBill: transporterBill },
      { ...base("PUR-B"), supplierBill: { ...transporterBill, invoiceNo: "INV-Y" } },
    ];
    expect(restoreLocalBackup(wrap(drafts), storage).ok).toBe(false);
  });

  it("rejects duplicate debit/credit note numbers across purchases for the same supplier", () => {
    const storage = new MemoryStorage();
    const note = { id: "NOTE-1", kind: "CREDIT", number: "CN-01", date: "2026-12-30", amount: "100", reason: "Rate adjustment" };
    const drafts = [
      { ...base("PUR-A"), supplierNotes: [note] },
      { ...base("PUR-B"), supplierNotes: [{ ...note, id: "NOTE-2" }] },
    ];
    expect(restoreLocalBackup(wrap(drafts), storage).ok).toBe(false);
  });
});

describe("Block Purchase backup payment reference integrity", () => {
  it("rejects duplicate payment references across different purchases", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-block-purchase-drafts-v1", JSON.stringify([]));
    const base = (id: string) => ({
      id, date: "2026-12-30", supplier: "Supplier", granite: "Black",
      location: "Quarry", rate: "100", negotiatedBy: "", paymentTerms: "Credit",
      loading: "Supplier", transport: "Factory", notes: "", status: "Draft", blocks: [],
    });
    const payment = (id: string) => ({ id, date: "2026-12-30", amount: "100", mode: "Bank Transfer", reference: "UTR-DUP-1", notes: "", savedAt: "2026-12-30T10:00:00.000Z" });
    const drafts = [{ ...base("PUR-A"), payments: [payment("PAY-A")] }, { ...base("PUR-B"), transporterPayments: [payment("PAY-B")] }];
    const result = restoreLocalBackup(JSON.stringify({
      format: "stonexa-local-backup", version: 1, exportedAt: "2026-12-30",
      data: { "stonexa-block-purchase-drafts-v1": JSON.stringify(drafts) },
    }), storage);
    expect(result.ok).toBe(false);
    expect(storage.getItem("stonexa-block-purchase-drafts-v1")).toBe("[]");
  });
});

describe("backup validation for Block Purchase and master records", () => {
  const wrap = (data: Record<string, string>) => JSON.stringify({
    format: "stonexa-local-backup", version: 1, exportedAt: "2026-12-30", data,
  });

  it("accepts a valid Journal date in YYYY-MM-DD format", () => {
    const storage = new MemoryStorage();
    const journal = [{
      id: "JV-VALID", sourceId: "SRC-VALID", sourceModule: "accounting", type: "GENERAL",
      date: "2026-12-30", description: "Balanced entry", createdAt: "2026-12-30T10:00:00.000Z",
      lines: [{ account: "Cash", debit: 100, credit: 0 }, { account: "Sales", debit: 0, credit: 100 }],
    }];
    const result = restoreLocalBackup(wrap({ "stonexa-accounting-journal-v1": JSON.stringify(journal) }), storage);
    expect(result).toMatchObject({ ok: true, restored: 1 });
    expect(storage.getItem("stonexa-accounting-journal-v1")).toContain("JV-VALID");
  });

  it("rejects malformed Block Purchase drafts before replacing existing drafts", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-block-purchase-drafts-v1", JSON.stringify([]));
    const malformed = [{
      id: "PUR-1", date: "2026-12-30", supplier: "Supplier", granite: "Black",
      location: "Quarry", rate: "100", negotiatedBy: "", paymentTerms: "Credit",
      loading: "Supplier", transport: "Factory", notes: "", status: "Draft",
      blocks: [{ id: "BLK-1", supplierMark: "A" }],
    }];
    const result = restoreLocalBackup(wrap({ "stonexa-block-purchase-drafts-v1": JSON.stringify(malformed) }), storage);
    expect(result.ok).toBe(false);
    expect(storage.getItem("stonexa-block-purchase-drafts-v1")).toBe("[]");
  });

  it("restores Block Purchase drafts containing multiple supplier bills", () => {
    const storage = new MemoryStorage();
    const draft = [{
      id: "PUR-3", date: "2026-12-30", supplier: "Supplier", granite: "Black",
      location: "Quarry", rate: "100", negotiatedBy: "", paymentTerms: "Credit",
      loading: "Supplier", transport: "Factory", notes: "", status: "Draft", blocks: [],
      supplierBills: [
        { invoiceNo: "INV-1", billDate: "2026-12-30", taxableAmount: "1000", gstRate: "18", freight: "0", loadingExpense: "0", royalty: "0", otherExpense: "0", notes: "" },
        { invoiceNo: "INV-2", billDate: "2026-12-30", taxableAmount: "2000", gstRate: "18", freight: "0", loadingExpense: "0", royalty: "0", otherExpense: "0", notes: "" },
      ],
    }];
    const result = restoreLocalBackup(wrap({ "stonexa-block-purchase-drafts-v1": JSON.stringify(draft) }), storage);
    expect(result.ok).toBe(true);
    expect(JSON.parse(storage.getItem("stonexa-block-purchase-drafts-v1") || "[]")[0].supplierBills).toHaveLength(2);
  });

  it("rejects duplicate supplier invoice numbers in a multi-bill purchase", () => {
    const storage = new MemoryStorage();
    const bill = { invoiceNo: "INV-DUP", billDate: "2026-12-30", taxableAmount: "1000", gstRate: "18", freight: "0", loadingExpense: "0", royalty: "0", otherExpense: "0", notes: "" };
    const draft = [{
      id: "PUR-4", date: "2026-12-30", supplier: "Supplier", granite: "Black",
      location: "Quarry", rate: "100", negotiatedBy: "", paymentTerms: "Credit",
      loading: "Supplier", transport: "Factory", notes: "", status: "Draft", blocks: [],
      supplierBills: [bill, { ...bill }],
    }];
    const result = restoreLocalBackup(wrap({ "stonexa-block-purchase-drafts-v1": JSON.stringify(draft) }), storage);
    expect(result.ok).toBe(false);
  });

  it("accepts a structurally valid Block Purchase draft", () => {
    const storage = new MemoryStorage();
    const draft = [{
      id: "PUR-2", date: "2026-12-30", supplier: "Supplier", granite: "Black",
      location: "Quarry", rate: "100", negotiatedBy: "", paymentTerms: "Credit",
      loading: "Supplier", transport: "Factory", notes: "", status: "Draft", blocks: [],
    }];
    const result = restoreLocalBackup(wrap({ "stonexa-block-purchase-drafts-v1": JSON.stringify(draft) }), storage);
    expect(result.ok).toBe(true);
  });

  it("rejects malformed Master Records before replacing current master data", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-master-records-v1", JSON.stringify({ granite: [{ id: 1, name: "Keep" }] }));
    const invalid = { granite: [{ id: "not-a-number", name: "Bad" }] };
    const result = restoreLocalBackup(wrap({ "stonexa-master-records-v1": JSON.stringify(invalid) }), storage);
    expect(result.ok).toBe(false);
    expect(storage.getItem("stonexa-master-records-v1")).toContain("Keep");
  });

  it("rejects malformed Block Purchase counters before replacing current data", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-block-purchase-counters-v1", JSON.stringify({ "BLK-2027-": 4 }));
    const result = restoreLocalBackup(wrap({ "stonexa-block-purchase-counters-v1": JSON.stringify({ "BLK-2027-": "five" }) }), storage);
    expect(result.ok).toBe(false);
    expect(storage.getItem("stonexa-block-purchase-counters-v1")).toContain("4");
  });
});


describe("object-shaped backup records", () => {
  const wrap = (data: Record<string, string>) => JSON.stringify({
    format: "stonexa-local-backup", version: 1, exportedAt: "2027-01-02", data,
  });

  it("restores valid Master Records stored as an object", () => {
    const storage = new MemoryStorage();
    const records = {
      granite: [{ id: 1, name: "Black Galaxy", color: "Black", origin: "Andhra Pradesh", thickness: "18, 20 mm" }],
      parties: [{ id: 2, name: "Supplier A", type: "Supplier", mobile: "9876543210", gst: "", openingBalance: "0" }],
    };
    const result = restoreLocalBackup(wrap({ "stonexa-master-records-v1": JSON.stringify(records) }), storage);
    expect(result.ok).toBe(true);
    expect(JSON.parse(storage.getItem("stonexa-master-records-v1") || "null")).toEqual(records);
  });

  it("rejects duplicate master record IDs", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-master-records-v1", JSON.stringify({ granite: [{ id: 1, name: "Keep" }] }));
    const duplicate = { granite: [{ id: 1, name: "A" }, { id: 1, name: "B" }] };
    const result = restoreLocalBackup(wrap({ "stonexa-master-records-v1": JSON.stringify(duplicate) }), storage);
    expect(result.ok).toBe(false);
    expect(storage.getItem("stonexa-master-records-v1")).toContain("Keep");
  });

  it("rejects trips that reference unknown blocks or assign a block twice", () => {
    const storage = new MemoryStorage();
    const baseDraft = {
      id: "PUR-TRIP", date: "2026-12-30", supplier: "Supplier", granite: "Black",
      location: "Quarry", rate: "100", negotiatedBy: "", paymentTerms: "Credit",
      loading: "Supplier", transport: "Factory", notes: "", status: "Draft",
      blocks: [{ id: "BLK-A", supplierMark: "A", length: "1", width: "1", height: "1", weightTon: "10", quality: "Standard", photoName: "", photoDataUrl: "", notes: "" }],
    };
    const unknown = [{ ...baseDraft, trips: [{ id: "T1", date: "2026-12-30", vehicleNo: "RJ01AB1234", blockIds: ["BLK-MISSING"] }] }];
    expect(restoreLocalBackup(wrap({ "stonexa-block-purchase-drafts-v1": JSON.stringify(unknown) }), storage).ok).toBe(false);
    const duplicate = [{ ...baseDraft, trips: [
      { id: "T1", date: "2026-12-30", vehicleNo: "RJ01AB1234", blockIds: ["BLK-A"] },
      { id: "T2", date: "2026-12-30", vehicleNo: "RJ01AB5678", blockIds: ["BLK-A"] },
    ] }];
    expect(restoreLocalBackup(wrap({ "stonexa-block-purchase-drafts-v1": JSON.stringify(duplicate) }), storage).ok).toBe(false);
  });

  it("rejects returns for unknown blocks and cumulative returns above purchased weight or value", () => {
    const storage = new MemoryStorage();
    const baseDraft = {
      id: "PUR-RET", date: "2026-12-30", supplier: "Supplier", granite: "Black",
      location: "Quarry", rate: "100", negotiatedBy: "", paymentTerms: "Credit",
      loading: "Supplier", transport: "Factory", notes: "", status: "Draft",
      blocks: [{ id: "BLK-A", supplierMark: "A", length: "1", width: "1", height: "1", weightTon: "10", quality: "Standard", photoName: "", photoDataUrl: "", notes: "" }],
    };
    const unknown = [{ ...baseDraft, purchaseReturns: [{ id: "R1", date: "2026-12-30", blockId: "BLK-MISSING", weightTon: "1", amount: "100", reason: "Return" }] }];
    expect(restoreLocalBackup(wrap({ "stonexa-block-purchase-drafts-v1": JSON.stringify(unknown) }), storage).ok).toBe(false);
    const overWeight = [{ ...baseDraft, purchaseReturns: [{ id: "R1", date: "2026-12-30", blockId: "BLK-A", weightTon: "11", amount: "1000", reason: "Return" }] }];
    expect(restoreLocalBackup(wrap({ "stonexa-block-purchase-drafts-v1": JSON.stringify(overWeight) }), storage).ok).toBe(false);
    const overValue = [{ ...baseDraft, purchaseReturns: [{ id: "R1", date: "2026-12-30", blockId: "BLK-A", weightTon: "2", amount: "1001", reason: "Return" }] }];
    expect(restoreLocalBackup(wrap({ "stonexa-block-purchase-drafts-v1": JSON.stringify(overValue) }), storage).ok).toBe(false);
  });

  it("restores valid Block Purchase counters stored as an object", () => {
    const storage = new MemoryStorage();
    const counters = { "BLK-2027-": 4, "PUR-2027-": 12 };
    const result = restoreLocalBackup(wrap({ "stonexa-block-purchase-counters-v1": JSON.stringify(counters) }), storage);
    expect(result.ok).toBe(true);
    expect(JSON.parse(storage.getItem("stonexa-block-purchase-counters-v1") || "null")).toEqual(counters);
  });

  it("rejects array-shaped Master Records and counters", () => {
    const storage = new MemoryStorage();
    storage.setItem("stonexa-master-records-v1", JSON.stringify({ granite: [] }));
    storage.setItem("stonexa-block-purchase-counters-v1", JSON.stringify({ "BLK-2027-": 2 }));
    const result = restoreLocalBackup(wrap({
      "stonexa-master-records-v1": JSON.stringify([]),
      "stonexa-block-purchase-counters-v1": JSON.stringify([2]),
    }), storage);
    expect(result.ok).toBe(false);
    expect(storage.getItem("stonexa-master-records-v1")).toContain("granite");
    expect(storage.getItem("stonexa-block-purchase-counters-v1")).toContain("2");
  });
});
