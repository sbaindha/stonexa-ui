import { describe, expect, it } from "vitest";
import {
  createGeneralPurchaseJournal,
  generalPurchaseIsStockItem,
  postGeneralPurchaseAccounting,
  receiveGeneralPurchaseStock,
  reverseGeneralPurchasePostings,
  replaceGeneralPurchasePostings,
  returnGeneralPurchaseStock,
  type GeneralPurchasePosting,
} from "./generalPurchaseIntegration";
import { readInventoryMovements, readJournal } from "./erpTransactions";
import { buildGeneralPurchaseSupplierReconciliation } from "./generalPurchaseIntegration";
import { generalPurchaseOutstanding, postGeneralPurchasePayment, listGeneralPurchasePayments, postGeneralPurchaseAdvance, generalPurchaseSupplierAdvanceBalance, allocateGeneralPurchaseAdvance, listGeneralPurchaseAdvances } from "./generalPurchasePayments";

function storage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: key => map.get(key) ?? null,
    key: index => [...map.keys()][index] ?? null,
    removeItem: key => { map.delete(key); },
    setItem: (key, value) => { map.set(key, String(value)); },
  };
}
const purchase = (overrides: Partial<GeneralPurchasePosting> = {}): GeneralPurchasePosting => ({
  id: "GP-100", date: "2026-12-31", supplier: "Shree Stone Suppliers", billNo: "12",
  category: "Consumables", item: "Diesel", quantity: 10, unit: "Litre", rate: 100,
  gstAmount: 180, total: 1180, ...overrides,
});

describe("General Purchase integration", () => {
  it("accepts valid calendar dates without depending on the browser timezone", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    receiveGeneralPurchaseStock(s, row, 10);
    expect(() => returnGeneralPurchaseStock(s, row, 1, "2026-12-31")).not.toThrow();
    expect(() => returnGeneralPurchaseStock(s, row, 1, "2026-02-30")).toThrow(/valid return date/);
  });

  it("creates a balanced purchase journal with GST separated from taxable value", () => {
    const entry = createGeneralPurchaseJournal(purchase());
    expect(entry.lines).toEqual([
      { account: "Inventory", debit: 1000, credit: 0 },
      { account: "Input GST (ITC pending review)", debit: 180, credit: 0 },
      { account: "Accounts Payable - Shree Stone Suppliers", debit: 0, credit: 1180 },
    ]);
  });

  it("posts accounting exactly once", () => {
    const s = storage();
    postGeneralPurchaseAccounting(s, purchase());
    expect(readJournal(s)).toHaveLength(1);
    expect(() => postGeneralPurchaseAccounting(s, purchase())).toThrow(/already posted/);
    expect(readJournal(s)).toHaveLength(1);
  });

  it("does not create stock for services", () => {
    const s = storage();
    const service = purchase({ category: "Services", unit: "Service", item: "Machine repair" });
    expect(generalPurchaseIsStockItem(service)).toBe(false);
    expect(receiveGeneralPurchaseStock(s, service)).toBeNull();
    expect(readInventoryMovements(s)).toHaveLength(0);
    expect(createGeneralPurchaseJournal(service).lines[0].account).toBe("Factory Expenses");
  });

  it("records inward only on explicit receipt and rejects excess receipt", () => {
    const s = storage();
    const row = purchase();
    expect(receiveGeneralPurchaseStock(s, row, 6)?.quantity).toBe(6);
    expect(readInventoryMovements(s)).toHaveLength(1);
    expect(receiveGeneralPurchaseStock(s, row, 2)?.quantity).toBe(2);
    expect(() => receiveGeneralPurchaseStock(s, row, 3)).toThrow(/remaining bill quantity/);
    expect(() => receiveGeneralPurchaseStock(s, purchase({ id: "GP-101" }), 11)).toThrow(/exceeds remaining bill quantity/);
  });

  it("reverses posted journal and stock with append-only entries", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    receiveGeneralPurchaseStock(s, row);
    const result = reverseGeneralPurchasePostings(s, row.id);
    expect(result).toEqual({ journalReversed: true, stockReversed: 1 });
    expect(readJournal(s)).toHaveLength(2);
    expect(readInventoryMovements(s)).toHaveLength(2);
    expect(readJournal(s)[1].reverses).toBe(readJournal(s)[0].id);
    expect(readInventoryMovements(s)[1].reverses).toBe(readInventoryMovements(s)[0].id);
    expect(reverseGeneralPurchasePostings(s, row.id)).toEqual({ journalReversed: false, stockReversed: 0 });
    expect(() => postGeneralPurchaseAccounting(s, row)).not.toThrow();
    expect(() => receiveGeneralPurchaseStock(s, row)).not.toThrow();
  });

  it("reconciles a 10 L purchase edit to 5 L across stock, journal and supplier ledger", () => {
    const s = storage();
    const original = purchase();
    postGeneralPurchaseAccounting(s, original);
    receiveGeneralPurchaseStock(s, original, 10);

    reverseGeneralPurchasePostings(s, original.id);
    const revised = purchase({ quantity: 5, gstAmount: 90, total: 590 });
    postGeneralPurchaseAccounting(s, revised);
    receiveGeneralPurchaseStock(s, revised, 5);

    const movements = readInventoryMovements(s);
    const stockBalance = movements.reduce((sum, row) => sum + (row.movement === "IN" ? row.quantity : row.movement === "OUT" ? -row.quantity : 0), 0);
    expect(stockBalance).toBe(5);

    const journal = readJournal(s);
    expect(journal).toHaveLength(3);
    const payableBalance = journal.reduce((sum, entry) => {
      const line = entry.lines.find(item => item.account === "Accounts Payable - Shree Stone Suppliers");
      return sum + (line?.credit ?? 0) - (line?.debit ?? 0);
    }, 0);
    expect(payableBalance).toBe(590);
    const supplierSummary = buildGeneralPurchaseSupplierReconciliation(journal);
    expect(supplierSummary).toEqual([{ supplier: "Shree Stone Suppliers", billCredits: 1770, reversalDebits: 1180, reversalCredits: 0, purchaseReturnDebits: 0, paymentDebits: 0, advanceAdjustments: 0, netPayable: 590, entries: 3 }]);
  });


  it("supports multiple partial inward batches without exceeding the bill quantity", () => {
    const s = storage();
    const row = purchase();
    expect(receiveGeneralPurchaseStock(s, row, 6)?.quantity).toBe(6);
    expect(receiveGeneralPurchaseStock(s, row, 4)?.quantity).toBe(4);
    expect(readInventoryMovements(s).filter(m => m.movement === "IN")).toHaveLength(2);
    expect(() => receiveGeneralPurchaseStock(s, row, 0.1)).toThrow(/remaining bill quantity/);
  });

  it("rejects supplier returns unless the original purchase is actively posted", () => {
    const s = storage();
    const row = purchase();
    expect(() => returnGeneralPurchaseStock(s, row, 1, "2026-12-31")).toThrow(/active posted purchase/);
    postGeneralPurchaseAccounting(s, row);
    expect(() => returnGeneralPurchaseStock(s, row, 1, "2026-12-31")).toThrow(/available inward stock/);
  });

  it("rejects supplier returns when the purchase payable is mapped to a different supplier", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    receiveGeneralPurchaseStock(s, row, 10);
    const journal = readJournal(s);
    journal[0].lines = journal[0].lines.map(line => line.account.startsWith("Accounts Payable - ")
      ? { ...line, account: "Accounts Payable - Wrong Supplier" }
      : line);
    s.setItem("stonexa-accounting-journal-v1", JSON.stringify(journal));

    expect(() => returnGeneralPurchaseStock(s, row, 1, "2026-12-31")).toThrow(/supplier does not match its accounting bill/);
    expect(readInventoryMovements(s)).toHaveLength(1);
    expect(readJournal(s)).toHaveLength(1);
  });

  it("reverses all receipt batches when a purchase is edited or deleted", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    receiveGeneralPurchaseStock(s, row, 4);
    receiveGeneralPurchaseStock(s, row, 6);
    const result = reverseGeneralPurchasePostings(s, row.id);
    expect(result.stockReversed).toBe(2);
    const net = readInventoryMovements(s).reduce((sum, m) => sum + (m.movement === "IN" ? m.quantity : m.movement === "OUT" ? -m.quantity : 0), 0);
    expect(net).toBe(0);
  });

  it("atomically replaces a purchase journal and its register storage value", () => {
    const s = storage();
    const original = purchase();
    postGeneralPurchaseAccounting(s, original);
    const revised = purchase({ quantity: 5, gstAmount: 90, total: 590 });
    replaceGeneralPurchasePostings(s, revised, { "stonexa-general-purchases-v1": JSON.stringify([revised]) });
    expect(JSON.parse(s.getItem("stonexa-general-purchases-v1") || "[]")).toEqual([revised]);
    expect(generalPurchaseOutstanding(readJournal(s), original.id)).toBe(590);
    expect(readJournal(s)).toHaveLength(3);
  });

  it("records a partial supplier return separately and reconciles stock and payable", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    receiveGeneralPurchaseStock(s, row, 10);

    const result = returnGeneralPurchaseStock(s, row, 5, "2026-12-31");
    expect(result.returnAmount).toBe(590);
    expect(result.movement.movement).toBe("OUT");
    expect(result.movement.quantity).toBe(5);

    const movements = readInventoryMovements(s);
    const stockBalance = movements.reduce((sum, entry) => sum + (entry.movement === "IN" ? entry.quantity : entry.movement === "OUT" ? -entry.quantity : 0), 0);
    expect(stockBalance).toBe(5);

    const journal = readJournal(s);
    expect(journal).toHaveLength(2);
    expect(journal[1].type).toBe("PURCHASE_RETURN");
    expect(journal[1].lines).toEqual([
      { account: "Accounts Payable - Shree Stone Suppliers", debit: 590, credit: 0 },
      { account: "Inventory", debit: 0, credit: 500 },
      { account: "Input GST (ITC pending review)", debit: 0, credit: 90 },
    ]);
    const summary = buildGeneralPurchaseSupplierReconciliation(journal);
    expect(summary[0].netPayable).toBe(590);
    expect(summary[0].reversalDebits).toBe(0);
    expect(summary[0].purchaseReturnDebits).toBe(590);
    expect(() => returnGeneralPurchaseStock(s, row, 6, "2026-12-31")).toThrow(/available inward stock/);
    expect(() => returnGeneralPurchaseStock(s, row, 1, "2026-99-99")).toThrow(/valid return date/);
  });


  it("reverses purchase return postings when the original purchase is edited or deleted", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    receiveGeneralPurchaseStock(s, row, 10);
    returnGeneralPurchaseStock(s, row, 5, "2026-12-31");

    const result = reverseGeneralPurchasePostings(s, row.id);
    expect(result).toEqual({ journalReversed: true, stockReversed: 2 });
    const movements = readInventoryMovements(s);
    const stockBalance = movements.reduce((sum, entry) => sum + (entry.movement === "IN" ? entry.quantity : entry.movement === "OUT" ? -entry.quantity : 0), 0);
    expect(stockBalance).toBe(0);
    const journal = readJournal(s);
    const payableBalance = journal.reduce((sum, entry) => {
      const line = entry.lines.find(item => item.account === "Accounts Payable - Shree Stone Suppliers");
      return sum + (line?.credit ?? 0) - (line?.debit ?? 0);
    }, 0);
    expect(payableBalance).toBe(0);
    const summary = buildGeneralPurchaseSupplierReconciliation(journal);
    expect(summary[0]).toMatchObject({ billCredits: 1180, reversalDebits: 1180, reversalCredits: 590, purchaseReturnDebits: 590, paymentDebits: 0, netPayable: 0 });
  });

  it("records partial and full supplier payments and prevents overpayment", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    expect(generalPurchaseOutstanding(readJournal(s), row.id)).toBe(1180);
    postGeneralPurchasePayment(s, row, { date: "2026-12-31", amount: 500, mode: "UPI", reference: "UTR-1" });
    expect(generalPurchaseOutstanding(readJournal(s), row.id)).toBe(680);
    expect(listGeneralPurchasePayments(readJournal(s), row.id)).toHaveLength(1);
    postGeneralPurchasePayment(s, row, { date: "2026-12-31", amount: 680, mode: "Bank" });
    expect(generalPurchaseOutstanding(readJournal(s), row.id)).toBe(0);
    expect(() => postGeneralPurchasePayment(s, row, { date: "2026-12-31", amount: 1, mode: "Cash" })).toThrow(/no outstanding/);
    expect(buildGeneralPurchaseSupplierReconciliation(readJournal(s))[0].paymentDebits).toBe(1180);
  });

  it("reverses supplier payments when a purchase is edited or deleted", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    postGeneralPurchasePayment(s, row, { date: "2026-12-31", amount: 300, mode: "Bank" });
    reverseGeneralPurchasePostings(s, row.id);
    expect(generalPurchaseOutstanding(readJournal(s), row.id)).toBe(0);
    expect(listGeneralPurchasePayments(readJournal(s), row.id)).toHaveLength(0);
    const payable = readJournal(s).reduce((sum, entry) => { const line = entry.lines.find(item => item.account === "Accounts Payable - Shree Stone Suppliers"); return sum + (line?.credit ?? 0) - (line?.debit ?? 0); }, 0);
    expect(payable).toBe(0);
  });

  it("records supplier advances and allocates them against bills without over-adjustment", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    const advance = postGeneralPurchaseAdvance(s, { supplier: row.supplier, date: "2026-12-31", amount: 700, mode: "Bank", reference: "ADV-UTR" });
    expect(advance.type).toBe("PURCHASE_ADVANCE");
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(s), row.supplier)).toBe(700);
    expect(listGeneralPurchaseAdvances(readJournal(s))).toHaveLength(1);
    const adjustment = allocateGeneralPurchaseAdvance(s, row, 500, "2026-12-31");
    expect(adjustment.type).toBe("PURCHASE_ADVANCE_ADJUSTMENT");
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(s), row.supplier)).toBe(200);
    expect(generalPurchaseOutstanding(readJournal(s), row.id)).toBe(680);
    expect(() => allocateGeneralPurchaseAdvance(s, row, 201, "2026-12-31")).toThrow(/available supplier advance/);
    expect(() => allocateGeneralPurchaseAdvance(s, row, 681, "2026-12-31")).toThrow(/available supplier advance/);
  });

  it("matches supplier advances across case and whitespace differences", () => {
    const s = storage();
    const row = purchase({ supplier: "shree   stone suppliers" });
    postGeneralPurchaseAccounting(s, row);
    postGeneralPurchaseAdvance(s, { supplier: "Shree Stone Suppliers", date: "2026-12-31", amount: 700, mode: "Bank" });
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(s), row.supplier)).toBe(700);
    allocateGeneralPurchaseAdvance(s, row, 500, "2026-12-31");
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(s), "SHREE STONE SUPPLIERS")).toBe(200);
    const adjustment = readJournal(s).find(entry => entry.type === "PURCHASE_ADVANCE_ADJUSTMENT");
    expect(adjustment?.lines.find(line => line.account.startsWith("Supplier Advances - "))?.account).toBe("Supplier Advances - Shree Stone Suppliers");
  });

  it("restores supplier advance when an adjusted purchase is reversed", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    postGeneralPurchaseAdvance(s, { supplier: row.supplier, date: "2026-12-31", amount: 700, mode: "Bank" });
    allocateGeneralPurchaseAdvance(s, row, 500, "2026-12-31");
    reverseGeneralPurchasePostings(s, row.id);
    expect(generalPurchaseSupplierAdvanceBalance(readJournal(s), row.supplier)).toBe(700);
    expect(generalPurchaseOutstanding(readJournal(s), row.id)).toBe(0);
  });

  it("prevents supplier returns from exceeding payable after prior payments or advance adjustments", () => {
    const s = storage();
    const row = purchase();
    postGeneralPurchaseAccounting(s, row);
    receiveGeneralPurchaseStock(s, row, 10);
    postGeneralPurchasePayment(s, row, { date: "2026-12-31", amount: 700, mode: "Bank" });
    expect(() => returnGeneralPurchaseStock(s, row, 5, "2026-12-31")).toThrow(/exceeds remaining supplier payable/);
    expect(readInventoryMovements(s)).toHaveLength(1);
    expect(readJournal(s)).toHaveLength(2);

    const s2 = storage();
    postGeneralPurchaseAccounting(s2, row);
    receiveGeneralPurchaseStock(s2, row, 10);
    postGeneralPurchasePayment(s2, row, { date: "2026-12-31", amount: 500, mode: "Bank" });
    const result = returnGeneralPurchaseStock(s2, row, 5, "2026-12-31");
    expect(result.returnAmount).toBe(590);
    expect(generalPurchaseOutstanding(readJournal(s2), row.id)).toBe(90);
  });

  it("rejects inconsistent purchase totals before posting", () => {
    expect(() => createGeneralPurchaseJournal(purchase({ total: 900 }))).toThrow(/Invalid General Purchase totals/);
  });
});
