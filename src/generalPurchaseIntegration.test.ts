import { describe, expect, it } from "vitest";
import {
  createGeneralPurchaseJournal,
  generalPurchaseIsStockItem,
  postGeneralPurchaseAccounting,
  receiveGeneralPurchaseStock,
  reverseGeneralPurchasePostings,
  returnGeneralPurchaseStock,
  type GeneralPurchasePosting,
} from "./generalPurchaseIntegration";
import { readInventoryMovements, readJournal } from "./erpTransactions";
import { buildGeneralPurchaseSupplierReconciliation } from "./generalPurchaseIntegration";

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

  it("records inward only on explicit receipt and rejects duplicate or excess receipt", () => {
    const s = storage();
    const row = purchase();
    expect(receiveGeneralPurchaseStock(s, row, 6)?.quantity).toBe(6);
    expect(readInventoryMovements(s)).toHaveLength(1);
    expect(() => receiveGeneralPurchaseStock(s, row, 2)).toThrow(/already been recorded/);
    expect(() => receiveGeneralPurchaseStock(s, purchase({ id: "GP-101" }), 11)).toThrow(/cannot exceed/);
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
    expect(supplierSummary).toEqual([{ supplier: "Shree Stone Suppliers", billCredits: 1770, reversalDebits: 1180, reversalCredits: 0, purchaseReturnDebits: 0, netPayable: 590, entries: 3 }]);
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
    expect(summary[0]).toMatchObject({ billCredits: 1180, reversalDebits: 1180, reversalCredits: 590, purchaseReturnDebits: 590, netPayable: 0 });
  });

  it("rejects inconsistent purchase totals before posting", () => {
    expect(() => createGeneralPurchaseJournal(purchase({ total: 900 }))).toThrow(/Invalid General Purchase totals/);
  });
});
