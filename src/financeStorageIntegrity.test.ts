import { describe, expect, it } from "vitest";
import { hasCorruptFinanceStorage } from "./financeStorageIntegrity";

const validJournalEntry = {
  id: "J-1", sourceId: "PUR-1", sourceModule: "purchase", type: "PURCHASE",
  date: "2027-01-02", description: "Purchase posting",
  lines: [
    { account: "Inventory", debit: 100, credit: 0 },
    { account: "Accounts Payable", debit: 0, credit: 100 },
  ],
  createdAt: "2027-01-02T08:00:00.000Z",
};

describe("Accounting local storage integrity", () => {
  it("accepts valid account, bank statement and balanced journal arrays", () => {
    expect(hasCorruptFinanceStorage(JSON.stringify([
      { code: "1000", name: "Cash & Bank", group: "Asset", opening: 100, active: true },
    ]), "accounts")).toBe(false);
    expect(hasCorruptFinanceStorage(JSON.stringify([
      { id: "B-1", date: "2027-01-02", description: "Bank debit", amount: -100, reference: "R1", matched: "" },
    ]), "bank")).toBe(false);
    expect(hasCorruptFinanceStorage(JSON.stringify([validJournalEntry]), "journal")).toBe(false);
    expect(hasCorruptFinanceStorage("[]", "journal")).toBe(false);
  });

  it("rejects malformed JSON, non-array roots and invalid rows", () => {
    for (const raw of ["{bad", JSON.stringify({}), JSON.stringify([null]), JSON.stringify([{}])]) {
      expect(hasCorruptFinanceStorage(raw, "accounts")).toBe(true);
      expect(hasCorruptFinanceStorage(raw, "bank")).toBe(true);
      expect(hasCorruptFinanceStorage(raw, "journal")).toBe(true);
    }
  });

  it("rejects unbalanced, malformed and invalid journal lines", () => {
    const invalidEntries = [
      { ...validJournalEntry, lines: [{ account: "Cash", debit: 100, credit: 0 }, { account: "Sales", debit: 0, credit: 90 }] },
      { ...validJournalEntry, lines: [{ account: "Cash", debit: 100, credit: 0 }, { account: "Sales", debit: 0, credit: -100 }] },
      { ...validJournalEntry, lines: [{ account: "Cash", debit: 100, credit: 0 }] },
      { ...validJournalEntry, lines: [{ account: "", debit: 100, credit: 0 }, { account: "Sales", debit: 0, credit: 100 }] },
      { ...validJournalEntry, createdAt: "not-a-date" },
    ];
    for (const entry of invalidEntries) {
      expect(hasCorruptFinanceStorage(JSON.stringify([entry]), "journal")).toBe(true);
    }
  });

  it("rejects duplicate journal IDs and dangling reversal references", () => {
    expect(hasCorruptFinanceStorage(JSON.stringify([validJournalEntry, { ...validJournalEntry, sourceId: "PUR-2" }]), "journal")).toBe(true);
    expect(hasCorruptFinanceStorage(JSON.stringify([{ ...validJournalEntry, reverses: "MISSING" }]), "journal")).toBe(true);
  });

  it("rejects cyclic journal reversal chains but accepts a valid reversal-of-reversal chain", () => {
    const original = { ...validJournalEntry, id: "J-ORIGINAL" };
    const reversal = { ...validJournalEntry, id: "J-REVERSAL", sourceId: "PUR-1:REV", type: "REVERSAL", reverses: "J-ORIGINAL" };
    const secondReversal = { ...validJournalEntry, id: "J-REVERSAL-2", sourceId: "PUR-1:REV:2", type: "REVERSAL", reverses: "J-REVERSAL" };
    expect(hasCorruptFinanceStorage(JSON.stringify([original, reversal, secondReversal]), "journal")).toBe(false);
    expect(hasCorruptFinanceStorage(JSON.stringify([
      { ...original, reverses: "J-REVERSAL" },
      reversal,
    ]), "journal")).toBe(true);
  });

  it("validates long reversal chains iteratively without recursion or quadratic scans", () => {
    const rows = Array.from({ length: 5000 }, (_, index) => ({
      ...validJournalEntry,
      id: `J-LONG-${index}`,
      sourceId: `PUR-LONG-${index}`,
      ...(index > 0 ? { reverses: `J-LONG-${index - 1}` } : {}),
    }));
    expect(hasCorruptFinanceStorage(JSON.stringify(rows), "journal")).toBe(false);
    rows[0] = { ...rows[0], reverses: "J-LONG-4999" };
    expect(hasCorruptFinanceStorage(JSON.stringify(rows), "journal")).toBe(true);
  });

  it("rejects approval rows missing required fields instead of treating them as an empty list", () => {
    expect(hasCorruptFinanceStorage(JSON.stringify([{ id: "APR-1", type: "Payment approval", entity: "PV-1", status: "Pending" }]), "approvals")).toBe(true);
    expect(hasCorruptFinanceStorage(JSON.stringify([{ id: "APR-1", type: "Payment approval", entity: "PV-1", detail: "₹ 2,00,000", status: "Pending", at: "2027-01-02T00:00:00.000Z" }]), "approvals")).toBe(false);
  });

  it("accepts absent storage as a new empty dataset", () => {
    expect(hasCorruptFinanceStorage(null, "accounts")).toBe(false);
    expect(hasCorruptFinanceStorage(null, "bank")).toBe(false);
    expect(hasCorruptFinanceStorage(null, "journal")).toBe(false);
  });
});
