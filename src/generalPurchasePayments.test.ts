import { describe, expect, it } from "vitest";
import {
  allocateGeneralPurchaseAdvance,
  generalPurchaseOutstanding,
  generalPurchaseSupplierAdvanceBalance,
  postGeneralPurchaseAdvance,
  postGeneralPurchasePayment,
  reverseGeneralPurchaseSettlement,
} from "./generalPurchasePayments";
import { createJournalEntry } from "./erpTransactions";
import type { GeneralPurchasePosting } from "./generalPurchaseIntegration";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}

const purchase: GeneralPurchasePosting = {
  id: "GP-TEST-1", date: "2026-12-31", supplier: "Test Supplier", billNo: "P1-001",
  category: "Raw Material", item: "Bearing", quantity: 10, unit: "Nos", rate: 100,
  gstAmount: 0, total: 1000,
};

function seedPurchase(storage: Storage, supplier = purchase.supplier) {
  const entry = createJournalEntry({
    sourceId: `GENERAL-PURCHASE:${purchase.id}`, sourceModule: "general-purchase", type: "PURCHASE",
    date: purchase.date, description: "Test purchase",
    lines: [{ account: "Inventory", debit: 1000, credit: 0 }, { account: `Accounts Payable - ${supplier}`, debit: 0, credit: 1000 }],
  });
  storage.setItem("stonexa-accounting-journal-v1", JSON.stringify([entry]));
}

describe("General Purchase settlement lifecycle", () => {
  it("supports partial and final payments and prevents payment beyond outstanding", () => {
    const storage = new MemoryStorage(); seedPurchase(storage);
    postGeneralPurchasePayment(storage, purchase, { date: "2026-12-31", amount: 300, mode: "Bank" });
    expect(generalPurchaseOutstanding(JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!), purchase.id)).toBe(700);
    postGeneralPurchasePayment(storage, purchase, { date: "2026-12-31", amount: 700, mode: "UPI", reference: "UPI-1" });
    const journal = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(generalPurchaseOutstanding(journal, purchase.id)).toBe(0);
    expect(() => postGeneralPurchasePayment(storage, purchase, { date: "2026-12-31", amount: 1, mode: "Cash" })).toThrow(/no outstanding amount/i);
  });

  it("rejects invalid dates, zero amounts and mismatched supplier mapping without writes", () => {
    const storage = new MemoryStorage(); seedPurchase(storage, "Wrong Supplier");

    expect(() => postGeneralPurchasePayment(storage, purchase, { date: "2026-02-30", amount: 100, mode: "Cash" })).toThrow(/valid payment date/i);
    expect(() => postGeneralPurchasePayment(storage, purchase, { date: "2026-12-31", amount: 0, mode: "Cash" })).toThrow(/greater than zero/i);
    expect(() => postGeneralPurchasePayment(storage, purchase, { date: "2026-12-31", amount: 100, mode: "Cash" })).toThrow(/supplier does not match/i);
    const after = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(after).toHaveLength(1);
    expect(after.some((entry: { type: string }) => entry.type === "PURCHASE_PAYMENT")).toBe(false);
  });

  it("tracks supplier advances separately and allocates only available advance against outstanding", () => {
    const storage = new MemoryStorage(); seedPurchase(storage);
    postGeneralPurchaseAdvance(storage, { supplier: "Test Supplier", date: "2026-12-31", amount: 500, mode: "Bank" });
    allocateGeneralPurchaseAdvance(storage, purchase, 200, "2026-12-31");
    const journal = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(generalPurchaseSupplierAdvanceBalance(journal, "test supplier")).toBe(300);
    expect(generalPurchaseOutstanding(journal, purchase.id)).toBe(800);
    expect(() => allocateGeneralPurchaseAdvance(storage, purchase, 301, "2026-12-31")).toThrow(/available supplier advance/i);
    postGeneralPurchaseAdvance(storage, { supplier: "Test Supplier", date: "2026-12-31", amount: 1000, mode: "Bank" });
    expect(() => allocateGeneralPurchaseAdvance(storage, purchase, 801, "2026-12-31")).toThrow(/bill outstanding/i);
  });

  it("reverses a supplier advance once and removes it from available balance", () => {
    const storage = new MemoryStorage();
    const advance = postGeneralPurchaseAdvance(storage, { supplier: "Test Supplier", date: "2026-12-31", amount: 500, mode: "Bank" });
    expect(generalPurchaseSupplierAdvanceBalance(JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!), "Test Supplier")).toBe(500);
    reverseGeneralPurchaseSettlement(storage, advance.id, "2026-12-31");
    const journal = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(generalPurchaseSupplierAdvanceBalance(journal, "Test Supplier")).toBe(0);
    expect(() => reverseGeneralPurchaseSettlement(storage, advance.id, "2026-12-31")).toThrow(/already been reversed/i);
  });

  it("blocks reversing a supplier advance while any of its supplier balance is allocated", () => {
    const storage = new MemoryStorage(); seedPurchase(storage);
    const advance = postGeneralPurchaseAdvance(storage, { supplier: "Test Supplier", date: "2026-12-31", amount: 500, mode: "Bank" });
    allocateGeneralPurchaseAdvance(storage, purchase, 200, "2026-12-31");
    expect(() => reverseGeneralPurchaseSettlement(storage, advance.id, "2026-12-31"))
      .toThrow(/reverse active supplier advance allocations before reversing/i);
    const journal = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(generalPurchaseSupplierAdvanceBalance(journal, "Test Supplier")).toBe(300);
    expect(journal.filter((entry: {type:string}) => entry.type === "REVERSAL")).toHaveLength(0);
  });

  it("allows reversing an advance after its active allocations are reversed", () => {
    const storage = new MemoryStorage(); seedPurchase(storage);
    const advance = postGeneralPurchaseAdvance(storage, { supplier: "Test Supplier", date: "2026-12-31", amount: 500, mode: "Bank" });
    const allocation = allocateGeneralPurchaseAdvance(storage, purchase, 200, "2026-12-31");
    reverseGeneralPurchaseSettlement(storage, allocation.id, "2026-12-31");
    reverseGeneralPurchaseSettlement(storage, advance.id, "2026-12-31");
    const journal = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(generalPurchaseSupplierAdvanceBalance(journal, "Test Supplier")).toBe(0);
    expect(generalPurchaseOutstanding(journal, purchase.id)).toBe(1000);
  });

  it("reverses an advance allocation once and restores both payable and advance balance", () => {
    const storage = new MemoryStorage(); seedPurchase(storage);
    postGeneralPurchaseAdvance(storage, { supplier: "Test Supplier", date: "2026-12-31", amount: 500, mode: "Bank" });
    const allocation = allocateGeneralPurchaseAdvance(storage, purchase, 200, "2026-12-31");
    reverseGeneralPurchaseSettlement(storage, allocation.id, "2026-12-31");
    const journal = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(generalPurchaseSupplierAdvanceBalance(journal, "Test Supplier")).toBe(500);
    expect(generalPurchaseOutstanding(journal, purchase.id)).toBe(1000);
    expect(() => reverseGeneralPurchaseSettlement(storage, allocation.id, "2026-12-31")).toThrow(/already been reversed/i);
  });

  it("reverses supplier payment and restores bill outstanding without deleting its audit trail", () => {
    const storage = new MemoryStorage(); seedPurchase(storage);
    const payment = postGeneralPurchasePayment(storage, purchase, { date: "2026-12-31", amount: 400, mode: "Bank" });
    expect(generalPurchaseOutstanding(JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!), purchase.id)).toBe(600);
    const reversal = reverseGeneralPurchaseSettlement(storage, payment.id, "2026-12-31");
    const journal = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(reversal.reverses).toBe(payment.id);
    expect(generalPurchaseOutstanding(journal, purchase.id)).toBe(1000);
    expect(journal).toHaveLength(3);
  });

  it("does not count unrelated accounting entries as purchase settlement or advances", () => {
    const storage = new MemoryStorage(); seedPurchase(storage);
    const unrelated = createJournalEntry({
      sourceId: "MANUAL-1", sourceModule: "accounting", type: "PAYMENT", date: "2026-12-31",
      description: "Unrelated supplier settlement",
      lines: [{ account: "Accounts Payable - Test Supplier", debit: 900, credit: 0 }, { account: "Cash & Bank", debit: 0, credit: 900 }],
    });
    storage.setItem("stonexa-accounting-journal-v1", JSON.stringify([
      ...JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!), unrelated,
    ]));
    const journal = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(generalPurchaseOutstanding(journal, purchase.id)).toBe(1000);
    expect(generalPurchaseSupplierAdvanceBalance(journal, "Test Supplier")).toBe(0);
  });
});
