import { describe, expect, it } from "vitest";
import {
  postGeneralPurchaseAccounting, receiveGeneralPurchaseStock, returnGeneralPurchaseStock, reverseGeneralPurchaseReturn,
  reverseGeneralPurchasePostings, replaceGeneralPurchasePostings, generalPurchaseTotalOutstanding,
} from "./generalPurchaseIntegration";
import {
  allocateGeneralPurchaseAdvance, generalPurchaseOutstanding, generalPurchaseSupplierAdvanceBalance,
  postGeneralPurchaseAdvance, postGeneralPurchasePayment, reverseGeneralPurchaseSettlement,
} from "./generalPurchasePayments";
import { readInventoryMovements, readJournal, reverseJournalEntry, reverseInventoryMovementEntry } from "./erpTransactions";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}

const purchase = {
  id: "GP-TEST-1", date: "2027-01-02", supplier: "ABC Stones", billNo: "INV-1",
  category: "Consumables", item: "Diamond blades", quantity: 10, unit: "Nos",
  rate: 100, gstAmount: 180, total: 1180,
};

describe("General Purchase accounting and stock lifecycle", () => {
  it("posts a balanced bill once and receives stock separately in partial batches", () => {
    const storage = new MemoryStorage();
    const posted = postGeneralPurchaseAccounting(storage, purchase);
    expect(posted.documentNo).toMatch(/^JV-\d{4}-\d{5}$/);
    expect(readJournal(storage)).toHaveLength(1);
    expect(() => postGeneralPurchaseAccounting(storage, purchase)).toThrow(/already posted/i);
    receiveGeneralPurchaseStock(storage, purchase, 4);
    receiveGeneralPurchaseStock(storage, purchase, 6);
    expect(readInventoryMovements(storage).filter(row => row.movement === "IN")).toHaveLength(2);
    expect(() => receiveGeneralPurchaseStock(storage, purchase, 1)).toThrow(/exceeds remaining/i);
  });

  it("records supplier payments and advances without allowing overpayment or over-adjustment", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    const payment = postGeneralPurchasePayment(storage, purchase, { date: purchase.date, amount: 500, mode: "Bank", reference: "PAY-500-1" });
    expect(payment.documentNo).toMatch(/^PV-\d{4}-\d{5}$/);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(680);
    expect(() => postGeneralPurchasePayment(storage, purchase, { date: purchase.date, amount: 681, mode: "Bank", reference: "PAY-OVER-1" })).toThrow(/exceeds outstanding/i);

    const advance = postGeneralPurchaseAdvance(storage, { supplier: purchase.supplier, date: purchase.date, amount: 300, mode: "Bank", reference: "ADV-300-1" });
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(300);
    allocateGeneralPurchaseAdvance(storage, purchase, 300, purchase.date);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(380);
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(0);
    expect(() => allocateGeneralPurchaseAdvance(storage, purchase, 1, purchase.date)).toThrow(/available supplier advance/i);

    const adjustment = readJournal(storage).find(row => row.type === "PURCHASE_ADVANCE_ADJUSTMENT");
    expect(adjustment).toBeDefined();
    reverseGeneralPurchaseSettlement(storage, adjustment!.id, purchase.date);
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(300);
    reverseGeneralPurchaseSettlement(storage, advance.id, purchase.date);
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(0);
  });

  it("replaces an edited bill atomically and reverses prior stock and journal postings", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase, { "stonexa-general-purchases-v1": JSON.stringify([purchase]) });
    receiveGeneralPurchaseStock(storage, purchase);
    const revised = { ...purchase, rate: 120, gstAmount: 216, total: 1416 };
    replaceGeneralPurchasePostings(storage, revised, { "stonexa-general-purchases-v1": JSON.stringify([revised]) });
    expect(JSON.parse(storage.getItem("stonexa-general-purchases-v1") ?? "[]")).toEqual([revised]);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(1416);
    expect(readInventoryMovements(storage).filter(row => row.reverses)).toHaveLength(1);
  });

  it("allows a supplier return after the bill has been fully paid and records supplier credit", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    receiveGeneralPurchaseStock(storage, purchase);
    postGeneralPurchasePayment(storage, purchase, { date: purchase.date, amount: purchase.total, mode: "Bank", reference: "PAY-FULL-1" });
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(0);

    const returned = returnGeneralPurchaseStock(storage, purchase, 2, purchase.date);
    expect(returned.returnAmount).toBe(236);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(-236);
    const returnEntry = readJournal(storage).find(row => row.id === returned.journal.id);
    expect(returnEntry?.lines.find(line => line.account === `Accounts Payable - ${purchase.supplier}`)?.debit).toBe(236);
    expect(readInventoryMovements(storage).filter(row => row.movement === "OUT")).toHaveLength(1);
  });

  it("reverses a supplier return in both the journal and inventory ledger", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    receiveGeneralPurchaseStock(storage, purchase);
    const returned = returnGeneralPurchaseStock(storage, purchase, 2, purchase.date);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(944);
    expect(readInventoryMovements(storage).filter(row => row.movement === "OUT")).toHaveLength(1);

    const reversal = reverseGeneralPurchaseReturn(storage, returned.journal.id, purchase.date);
    expect(reversal.journal.type).toBe("REVERSAL");
    expect(reversal.journal.reverses).toBe(returned.journal.id);
    expect(reversal.movement.movement).toBe("IN");
    expect(reversal.movement.reverses).toBe(returned.movement.id);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(1180);
    expect(() => reverseGeneralPurchaseReturn(storage, returned.journal.id, purchase.date)).toThrow(/already been reversed/i);
  });

  it("nets supplier credits only against the same supplier in the dashboard total", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    receiveGeneralPurchaseStock(storage, purchase);
    postGeneralPurchasePayment(storage, purchase, { date: purchase.date, amount: purchase.total, mode: "Bank", reference: "PAY-ALPHA-FULL" });
    returnGeneralPurchaseStock(storage, purchase, 2, purchase.date);

    const otherSupplierPurchase = {
      ...purchase, id: "GP-TEST-2", supplier: "XYZ Minerals", billNo: "INV-2",
      quantity: 5, rate: 100, gstAmount: 0, total: 500,
    };
    postGeneralPurchaseAccounting(storage, otherSupplierPurchase);
    expect(generalPurchaseTotalOutstanding(readJournal(storage))).toBe(500);
  });


  it("does not reverse inward stock belonging to a purchase with a longer ID prefix", () => {
    const storage = new MemoryStorage();
    const shorter = { ...purchase, id: "GP-PREFIX-1" };
    const longer = { ...purchase, id: "GP-PREFIX-10", billNo: "INV-10" };
    postGeneralPurchaseAccounting(storage, shorter);
    postGeneralPurchaseAccounting(storage, longer);
    receiveGeneralPurchaseStock(storage, shorter);
    receiveGeneralPurchaseStock(storage, longer);

    const result = reverseGeneralPurchasePostings(storage, shorter.id);
    const movements = readInventoryMovements(storage);
    const shorterInward = movements.find(row => row.itemId === shorter.id && row.movement === "IN")!;
    const longerInward = movements.find(row => row.itemId === longer.id && row.movement === "IN")!;

    expect(result.stockReversed).toBe(1);
    expect(movements.some(row => row.reverses === shorterInward.id)).toBe(true);
    expect(movements.some(row => row.reverses === longerInward.id)).toBe(false);
  });

  it("does not reverse another purchase's inward stock when replacing a shorter-ID bill", () => {
    const storage = new MemoryStorage();
    const shorter = { ...purchase, id: "GP-EDIT-2" };
    const longer = { ...purchase, id: "GP-EDIT-20", billNo: "INV-20" };
    postGeneralPurchaseAccounting(storage, shorter);
    postGeneralPurchaseAccounting(storage, longer);
    receiveGeneralPurchaseStock(storage, shorter);
    receiveGeneralPurchaseStock(storage, longer);

    replaceGeneralPurchasePostings(storage, { ...shorter, rate: 110, gstAmount: 198, total: 1298 });
    const movements = readInventoryMovements(storage);
    const longerInward = movements.find(row => row.itemId === longer.id && row.movement === "IN")!;

    expect(movements.some(row => row.reverses === longerInward.id)).toBe(false);
  });

  it("returns only received stock and reverses linked purchase entries append-only", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    expect(() => returnGeneralPurchaseStock(storage, purchase, 1)).toThrow(/available inward stock/i);
    receiveGeneralPurchaseStock(storage, purchase);
    const returned = returnGeneralPurchaseStock(storage, purchase, 2, purchase.date);
    expect(returned.returnAmount).toBe(236);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(944);
    const before = readJournal(storage).length;
    const result = reverseGeneralPurchasePostings(storage, purchase.id);
    expect(result.journalReversed).toBe(true);
    expect(result.stockReversed).toBe(2);
    expect(readJournal(storage).length).toBeGreaterThan(before);
    expect(readInventoryMovements(storage).filter(row => row.reverses)).toHaveLength(2);
  });
});


describe("General Purchase settlement reversal and supplier isolation", () => {
  it("restores bill outstanding when a payment is reversed and prevents a second reversal", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    const payment = postGeneralPurchasePayment(storage, purchase, { date: purchase.date, amount: 500, mode: "Bank", reference: "PAY-REVERSAL-500" });
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(680);

    reverseGeneralPurchaseSettlement(storage, payment.id, purchase.date);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(1180);
    expect(() => reverseGeneralPurchaseSettlement(storage, payment.id, purchase.date)).toThrow(/already been reversed/i);

    const replacementPayment = postGeneralPurchasePayment(storage, purchase, { date: purchase.date, amount: 1180, mode: "Bank", reference: "PAY-REPLACEMENT-1" });
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(0);
    expect(replacementPayment.type).toBe("PURCHASE_PAYMENT");
  });

  it("rejects negative, zero or non-finite purchase quantities and negative rates", () => {
    const storage = new MemoryStorage();
    expect(() => postGeneralPurchaseAccounting(storage, { ...purchase, quantity: -10, rate: -100 })).toThrow(/invalid general purchase totals/i);
    expect(() => postGeneralPurchaseAccounting(storage, { ...purchase, quantity: 0 })).toThrow(/invalid general purchase totals/i);
    expect(() => postGeneralPurchaseAccounting(storage, { ...purchase, quantity: Number.NaN })).toThrow(/invalid general purchase totals/i);
    expect(() => postGeneralPurchaseAccounting(storage, { ...purchase, rate: -100 })).toThrow(/invalid general purchase totals/i);
    expect(() => postGeneralPurchaseAccounting(storage, { ...purchase, rate: Number.POSITIVE_INFINITY })).toThrow(/invalid general purchase totals/i);
    expect(readJournal(storage)).toHaveLength(0);
  });

  it("rejects invalid and future-dated General Purchase bills", () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 1);
    const future = new Date(futureDate.getTime() - futureDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    expect(() => postGeneralPurchaseAccounting(new MemoryStorage(), { ...purchase, date: future })).toThrow(/invalid general purchase totals/i);
    expect(() => postGeneralPurchaseAccounting(new MemoryStorage(), { ...purchase, date: "2027-02-31" })).toThrow(/invalid general purchase totals/i);
  });

  it("rejects future and pre-purchase transaction dates", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 1);
    const future = new Date(futureDate.getTime() - futureDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const beforePurchase = "2027-01-01";

    expect(() => postGeneralPurchasePayment(storage, purchase, { date: future, amount: 100, mode: "Bank" })).toThrow(/not in the future/i);
    expect(() => postGeneralPurchasePayment(storage, purchase, { date: beforePurchase, amount: 100, mode: "Bank" })).toThrow(/before the purchase date/i);
    expect(() => postGeneralPurchaseAdvance(storage, { supplier: purchase.supplier, date: future, amount: 100, mode: "Bank" })).toThrow(/not in the future/i);
    expect(() => allocateGeneralPurchaseAdvance(storage, purchase, 100, beforePurchase)).toThrow(/before the purchase date/i);
    expect(() => returnGeneralPurchaseStock(storage, purchase, 1, future)).toThrow(/not in the future/i);
    expect(() => returnGeneralPurchaseStock(storage, purchase, 1, beforePurchase)).toThrow(/before the purchase date/i);
  });


  it("requires non-cash references and prevents duplicate references per supplier across payments and advances", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    expect(() => postGeneralPurchasePayment(storage, purchase, { date: purchase.date, amount: 100, mode: "Bank" })).toThrow(/reference is required/i);
    postGeneralPurchaseAdvance(storage, { supplier: purchase.supplier, date: purchase.date, amount: 100, mode: "Bank", reference: "UTR-ABC-001" });
    expect(() => postGeneralPurchasePayment(storage, purchase, { date: purchase.date, amount: 100, mode: "UPI", reference: "utr-abc-001" })).toThrow(/already been recorded/i);
    expect(() => postGeneralPurchaseAdvance(storage, { supplier: purchase.supplier, date: purchase.date, amount: 100, mode: "Bank", reference: "UTR-ABC-001" })).toThrow(/already been recorded/i);
    const otherSupplier = { ...purchase, id: "GP-OTHER", supplier: "XYZ Minerals", billNo: "INV-OTHER", total: 1180 };
    postGeneralPurchaseAccounting(storage, otherSupplier);
    expect(postGeneralPurchasePayment(storage, otherSupplier, { date: otherSupplier.date, amount: 100, mode: "Bank", reference: "UTR-ABC-001" }).type).toBe("PURCHASE_PAYMENT");
  });

  it("does not allow an advance belonging to another supplier to settle this bill", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    postGeneralPurchaseAdvance(storage, { supplier: "XYZ Minerals", date: purchase.date, amount: 700, mode: "Bank", reference: "ADV-XYZ-700" });

    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), "XYZ Minerals")).toBe(700);
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(0);
    expect(() => allocateGeneralPurchaseAdvance(storage, purchase, 100, purchase.date)).toThrow(/available supplier advance/i);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(1180);
  });

  it("requires active allocations to be reversed before reversing their supplier advance", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    const advance = postGeneralPurchaseAdvance(storage, { supplier: purchase.supplier, date: purchase.date, amount: 300, mode: "Bank", reference: "ADV-300-1" });
    allocateGeneralPurchaseAdvance(storage, purchase, 200, purchase.date);

    expect(() => reverseGeneralPurchaseSettlement(storage, advance.id, purchase.date)).toThrow(/reverse active supplier advance allocations/i);
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(100);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(980);
  });
});


describe("General Purchase edit and delete linked transaction integrity", () => {
  it("reverses bill-linked payments, returns, advance allocations and stock together when editing", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    receiveGeneralPurchaseStock(storage, purchase);
    const returned = returnGeneralPurchaseStock(storage, purchase, 2, purchase.date);
    const payment = postGeneralPurchasePayment(storage, purchase, {
      date: purchase.date, amount: 200, mode: "Bank", reference: "EDIT-LINKED-PAY-200",
    });
    postGeneralPurchaseAdvance(storage, {
      supplier: purchase.supplier, date: purchase.date, amount: 100, mode: "Bank", reference: "EDIT-LINKED-ADV-100",
    });
    const allocation = allocateGeneralPurchaseAdvance(storage, purchase, 100, purchase.date);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(644);

    const revised = { ...purchase, rate: 120, gstAmount: 216, total: 1416 };
    replaceGeneralPurchasePostings(storage, revised, {
      "stonexa-general-purchases-v1": JSON.stringify([revised]),
    });

    const journal = readJournal(storage);
    const reversals = journal.filter(row => row.type === "REVERSAL");
    expect(reversals.map(row => row.reverses)).toEqual(expect.arrayContaining([
      returned.journal.id, payment.id, allocation.id,
    ]));
    expect(generalPurchaseOutstanding(journal, purchase.id)).toBe(1416);
    expect(generalPurchaseSupplierAdvanceBalance(journal, purchase.supplier)).toBe(100);
    expect(readInventoryMovements(storage).filter(row => row.reverses)).toHaveLength(2);
  });

  it("reverses every active linked posting and stock movement when deleting a bill", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    receiveGeneralPurchaseStock(storage, purchase);
    const returned = returnGeneralPurchaseStock(storage, purchase, 1, purchase.date);
    const payment = postGeneralPurchasePayment(storage, purchase, {
      date: purchase.date, amount: 100, mode: "Bank", reference: "DELETE-LINKED-PAY-100",
    });
    const allocationAdvance = postGeneralPurchaseAdvance(storage, {
      supplier: purchase.supplier, date: purchase.date, amount: 50, mode: "Bank", reference: "DELETE-LINKED-ADV-50",
    });
    const allocation = allocateGeneralPurchaseAdvance(storage, purchase, 50, purchase.date);

    reverseGeneralPurchasePostings(storage, purchase.id, {
      "stonexa-general-purchases-v1": JSON.stringify([]),
    });

    const journal = readJournal(storage);
    const reversedIds = new Set(journal.filter(row => row.type === "REVERSAL").map(row => row.reverses));
    expect([...reversedIds]).toEqual(expect.arrayContaining([
      payment.id, allocation.id, returned.journal.id,
      journal.find(row => row.sourceId === `GENERAL-PURCHASE:${purchase.id}` && row.type === "PURCHASE")!.id,
    ]));
    expect(generalPurchaseOutstanding(journal, purchase.id)).toBe(0);
    expect(generalPurchaseSupplierAdvanceBalance(journal, purchase.supplier)).toBe(50);
    expect(readInventoryMovements(storage).filter(row => row.reverses)).toHaveLength(2);
    expect(journal.some(row => row.id === allocationAdvance.id)).toBe(true);
  });
});


describe("General Purchase pooled supplier advance reversal", () => {
  it("allows reversing an advance when the remaining supplier pool can absorb it", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    const first = postGeneralPurchaseAdvance(storage, {
      supplier: purchase.supplier, date: purchase.date, amount: 1000, mode: "Bank", reference: "POOL-ADV-1000-A",
    });
    postGeneralPurchaseAdvance(storage, {
      supplier: purchase.supplier, date: purchase.date, amount: 1000, mode: "Bank", reference: "POOL-ADV-1000-B",
    });
    allocateGeneralPurchaseAdvance(storage, purchase, 500, purchase.date);
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(1500);

    expect(() => reverseGeneralPurchaseSettlement(storage, first.id, purchase.date)).not.toThrow();
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(500);
  });

  it("blocks reversing an advance when it would make the supplier pool negative", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    const advance = postGeneralPurchaseAdvance(storage, {
      supplier: purchase.supplier, date: purchase.date, amount: 1000, mode: "Bank", reference: "POOL-ADV-1000-C",
    });
    allocateGeneralPurchaseAdvance(storage, purchase, 900, purchase.date);
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(100);
    expect(() => reverseGeneralPurchaseSettlement(storage, advance.id, purchase.date)).toThrow(/advance has already been used/i);
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(100);
  });
  it("keeps a reactivated supplier return in payable and stock calculations", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    receiveGeneralPurchaseStock(storage, purchase);
    const returned = returnGeneralPurchaseStock(storage, purchase, 2, purchase.date);
    const firstReversal = reverseGeneralPurchaseReturn(storage, returned.journal.id, purchase.date);
    const journalRestore = reverseJournalEntry(firstReversal.journal, purchase.date);
    const movementRestore = reverseInventoryMovementEntry(firstReversal.movement);
    storage.setItem("stonexa-accounting-journal-v1", JSON.stringify([...readJournal(storage), journalRestore]));
    storage.setItem("stonexa-inventory-movements-v1", JSON.stringify([...readInventoryMovements(storage), movementRestore]));

    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(944);
    expect(() => receiveGeneralPurchaseStock(storage, purchase, 1)).toThrow(/exceeds remaining/i);

    const secondReversal = reverseGeneralPurchaseReturn(storage, returned.journal.id, purchase.date);
    expect(secondReversal.journal.reverses).toBe(returned.journal.id);
    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(1180);
  });

  it("restores payment and supplier advance balances after reversal-of-reversal", () => {
    const storage = new MemoryStorage();
    postGeneralPurchaseAccounting(storage, purchase);
    const payment = postGeneralPurchasePayment(storage, purchase, { date: purchase.date, amount: 200, mode: "Bank", reference: "CHAIN-PAY-200" });
    const advance = postGeneralPurchaseAdvance(storage, { supplier: purchase.supplier, date: purchase.date, amount: 300, mode: "Bank", reference: "CHAIN-ADV-300" });
    const paymentReversal = reverseGeneralPurchaseSettlement(storage, payment.id, purchase.date);
    const advanceReversal = reverseGeneralPurchaseSettlement(storage, advance.id, purchase.date);
    const paymentRestore = reverseJournalEntry(paymentReversal, purchase.date);
    const advanceRestore = reverseJournalEntry(advanceReversal, purchase.date);
    storage.setItem("stonexa-accounting-journal-v1", JSON.stringify([...readJournal(storage), paymentRestore, advanceRestore]));

    expect(generalPurchaseOutstanding(readJournal(storage), purchase.id)).toBe(980);
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(storage), purchase.supplier)).toBe(300);
    expect(() => reverseGeneralPurchaseSettlement(storage, payment.id, purchase.date)).not.toThrow();
  });

});
