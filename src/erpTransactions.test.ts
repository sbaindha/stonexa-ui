import { describe, expect, it } from 'vitest';
import { commitStorageTransaction, commitInventoryMovementWithRows, commitInventoryMovementsWithChanges, commitJournalEntryWithChanges, decideStockAdjustment, decideStockTransfer, createJournalEntry, postJournalEntry, postInventoryMovement, readInventoryMovements, readJournal, reverseInventoryMovement, createInventoryMovementEntry, reverseInventoryMovementEntry, reverseJournalEntry, isEffectivelyReversed, validateJournalLines, journalEntryForVoucher, findBankStatementMatch } from './erpTransactions';

function storage(): Storage { const map = new Map<string, string>(); return { get length() { return map.size; }, clear: () => map.clear(), getItem: k => map.get(k) ?? null, key: i => [...map.keys()][i] ?? null, removeItem: k => { map.delete(k); }, setItem: (k, v) => { map.set(k, String(v)); } }; }

describe('ERP transaction primitives', () => {
  it('rejects unbalanced journal lines', () => expect(validateJournalLines([{ account: 'Cash', debit: 100, credit: 0 }, { account: 'Payable', debit: 0, credit: 90 }]).ok).toBe(false));

  it('maps common business vouchers to correct balanced account directions', () => {
    const bill = journalEntryForVoucher(['V-1', 'Granite Supplier', 'Supplier bill', '100000', '', '29 Dec 2026']);
    const payment = journalEntryForVoucher(['V-2', 'Granite Supplier', 'Supplier payment', '30000', '', '29 Dec 2026']);
    const receipt = journalEntryForVoucher(['V-3', 'Customer A', 'Customer receipt', '25000', '', '29 Dec 2026']);
    const salary = journalEntryForVoucher(['V-4', 'Ramesh', 'Salary payment', '12000', '', '29 Dec 2026']);
    expect(bill?.lines[1]).toMatchObject({ account: 'Accounts Payable - Granite Supplier', credit: 100000 });
    expect(payment?.lines[0]).toMatchObject({ account: 'Accounts Payable - Granite Supplier', debit: 30000 });
    expect(receipt?.lines[1]).toMatchObject({ account: 'Accounts Receivable - Customer A', credit: 25000 });
    expect(salary?.lines[0]).toMatchObject({ account: 'Expense - Ramesh', debit: 12000 });
  });
  it("posts supplier advances to Supplier Advances and reverses them to the same account", () => {
    const advance = journalEntryForVoucher(['V-ADV-1', 'Granite Supplier', 'Block purchase supplier advance payment PAY-1', '30000', 'NEFT', '29 Dec 2026']);
    expect(advance?.lines).toEqual([
      { account: 'Supplier Advances - Granite Supplier', debit: 30000, credit: 0 },
      { account: 'Cash / Bank', debit: 0, credit: 30000 },
    ]);
    const reversal = journalEntryForVoucher(['RV-ADV-1', 'Granite Supplier', 'Reversal of Block purchase supplier advance payment PAY-1', '30000', 'Reversal', '29 Dec 2026']);
    expect(reversal?.lines).toEqual([
      { account: 'Supplier Advances - Granite Supplier', debit: 0, credit: 30000 },
      { account: 'Cash / Bank', debit: 30000, credit: 0 },
    ]);
  });
  it("rejects malformed journal lines without throwing", () => {
    expect(validateJournalLines([null, { account: "Cash", debit: 1, credit: 0 }] as never)).toMatchObject({ ok: false });
    expect(validateJournalLines([{ account: 42, debit: 1, credit: 0 }, { account: "Bank", debit: 0, credit: 1 }] as never)).toMatchObject({ ok: false });
    expect(validateJournalLines([{ account: "Cash", debit: "1", credit: 0 }, { account: "Bank", debit: 0, credit: 1 }] as never)).toMatchObject({ ok: false });
  });

  it('posts balanced journal once and reverses debit/credit sides', () => {
    const s = storage(); const e = createJournalEntry({ sourceId: 'BILL-1', sourceModule: 'purchase', type: 'BILL', date: '2026-12-29', description: 'Supplier bill', lines: [{ account: 'Inventory', debit: 100, credit: 0 }, { account: 'Accounts Payable', debit: 0, credit: 100 }] });
    expect(postJournalEntry(s, e).ok).toBe(true); expect(postJournalEntry(s, e).duplicate).toBe(true);
    const rev = reverseJournalEntry(e); expect(rev.lines[0].debit).toBe(0); expect(rev.lines[0].credit).toBe(100); expect(readJournal(s)).toHaveLength(1);
  });
  it("approves a stock transfer with paired OUT/IN movements and atomic location updates", () => {
    const s = storage();
    const snapshot = { transferId: "TRF-9", itemId: "SLB-9", from: "Rack A1", to: "Warehouse B", date: "01 Jan 2027", user: "Owner" };
    const transferRows = [["TRF-9", "SLB-9", "Rack A1", "Warehouse B", "01 Jan 2027", "Owner", "Pending", "Pending"]];
    const slabRows = [["SLB-9", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Available", "—", "—", "—", "—", "Rack A1"]];
    const approvals = [{ id: "APR-9", type: "Stock transfer", entity: "TRF-9", detail: "Transfer", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryTransfer: snapshot }];
    s.setItem("stonexa-module-stockTransfer-v1", JSON.stringify(transferRows));
    s.setItem("stonexa-module-slabInventory-v1", JSON.stringify(slabRows));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    decideStockTransfer(s, snapshot, approvals, "Approved");
    const updatedSlab = JSON.parse(s.getItem("stonexa-module-slabInventory-v1") || "[]")[0];
    expect(updatedSlab[10]).toBe("Warehouse B");
    expect(updatedSlab[2]).toBe("Polished · Warehouse B");
    const updatedTransfer = JSON.parse(s.getItem("stonexa-module-stockTransfer-v1") || "[]")[0];
    expect(updatedTransfer[6]).toBe("Approved");
    expect(updatedTransfer[7]).toBe("Approved by Owner");
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]")[0].status).toBe("Approved");
    expect(readInventoryMovements(s).map(row => row.movement)).toEqual(["OUT", "IN"]);
  });

  it("fails closed when duplicate stock transfer rows share the same ID", () => {
    const s = storage();
    const snapshot = { transferId: "TRF-DUP", itemId: "BLK-DUP", from: "Yard A", to: "Yard B", date: "01 Jan 2027", user: "Owner" };
    const transfer = ["TRF-DUP", "BLK-DUP", "Yard A", "Yard B", "01 Jan 2027", "Owner", "Pending", "Pending"];
    const approvals = [{ id: "APR-DUP", type: "Stock transfer", entity: "TRF-DUP", detail: "Transfer", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryTransfer: snapshot }];
    s.setItem("stonexa-module-stockTransfer-v1", JSON.stringify([transfer, transfer]));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    s.setItem("stonexa-module-blockYard-v1", JSON.stringify([["BLK-DUP", "Black Galaxy", "10", "Available", "Yard A"]]));
    expect(() => decideStockTransfer(s, snapshot, approvals, "Approved")).toThrow(/exactly one transfer row/i);
    expect(readInventoryMovements(s)).toHaveLength(0);
    expect(JSON.parse(s.getItem("stonexa-module-stockTransfer-v1") || "[]")).toHaveLength(2);
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]")[0].status).toBe("Pending");
  });

  it("fails closed when multiple pending approvals refer to one stock transfer", () => {
    const s = storage();
    const snapshot = { transferId: "TRF-DUP-APR", itemId: "BLK-DUP-APR", from: "Yard A", to: "Yard B", date: "01 Jan 2027", user: "Owner" };
    const transfer = [["TRF-DUP-APR", "BLK-DUP-APR", "Yard A", "Yard B", "01 Jan 2027", "Owner", "Pending", "Pending"]];
    const approvals = [
      { id: "APR-DUP-1", type: "Stock transfer", entity: "TRF-DUP-APR", detail: "Transfer", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryTransfer: snapshot },
      { id: "APR-DUP-2", type: "Stock transfer", entity: "TRF-DUP-APR", detail: "Transfer duplicate", status: "Pending", at: "2027-01-01T00:01:00.000Z", inventoryTransfer: snapshot },
    ];
    s.setItem("stonexa-module-stockTransfer-v1", JSON.stringify(transfer));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    s.setItem("stonexa-module-blockYard-v1", JSON.stringify([["BLK-DUP-APR", "Black Galaxy", "10", "Available", "Yard A"]]));
    expect(() => decideStockTransfer(s, snapshot, approvals, "Approved")).toThrow(/exactly one pending approval/i);
    expect(readInventoryMovements(s)).toHaveLength(0);
    expect(JSON.parse(s.getItem("stonexa-module-stockTransfer-v1") || "[]")[0][6]).toBe("Pending");
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]").every((row: { status: string }) => row.status === "Pending")).toBe(true);
  });

  it("rejects a stock transfer without changing inventory when source location does not match", () => {
    const s = storage();
    const snapshot = { transferId: "TRF-10", itemId: "SLB-10", from: "Wrong Rack", to: "Warehouse B", date: "01 Jan 2027", user: "Owner" };
    const transferRows = [["TRF-10", "SLB-10", "Wrong Rack", "Warehouse B", "01 Jan 2027", "Owner", "Pending", "Pending"]];
    const slabRows = [["SLB-10", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Available", "—", "—", "—", "—", "Rack A1"]];
    const approvals = [{ id: "APR-10", type: "Stock transfer", entity: "TRF-10", detail: "Transfer", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryTransfer: snapshot }];
    s.setItem("stonexa-module-stockTransfer-v1", JSON.stringify(transferRows));
    s.setItem("stonexa-module-slabInventory-v1", JSON.stringify(slabRows));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    expect(() => decideStockTransfer(s, snapshot, approvals, "Approved")).toThrow(/source location mismatch/i);
    expect(JSON.parse(s.getItem("stonexa-module-slabInventory-v1") || "[]")[0][10]).toBe("Rack A1");
    expect(readInventoryMovements(s)).toHaveLength(0);
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]")[0].status).toBe("Pending");
  });

  it("fails closed when duplicate inventory rows share a stock transfer item ID", () => {
    const s = storage();
    const snapshot = { transferId: "TRF-DUP-ITEM", itemId: "BLK-DUP-ITEM", from: "Yard A", to: "Yard B", date: "01 Jan 2027", user: "Owner" };
    const transfer = [["TRF-DUP-ITEM", "BLK-DUP-ITEM", "Yard A", "Yard B", "01 Jan 2027", "Owner", "Pending", "Pending"]];
    const approvals = [{ id: "APR-DUP-ITEM", type: "Stock transfer", entity: "TRF-DUP-ITEM", detail: "Transfer", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryTransfer: snapshot }];
    const block = ["BLK-DUP-ITEM", "Black Galaxy", "10", "Available", "Yard A"];
    s.setItem("stonexa-module-stockTransfer-v1", JSON.stringify(transfer));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    s.setItem("stonexa-module-blockYard-v1", JSON.stringify([block, block]));
    expect(() => decideStockTransfer(s, snapshot, approvals, "Approved")).toThrow(/exactly one inventory row/i);
    expect(readInventoryMovements(s)).toHaveLength(0);
    expect(JSON.parse(s.getItem("stonexa-module-blockYard-v1") || "[]")).toHaveLength(2);
    expect(JSON.parse(s.getItem("stonexa-module-stockTransfer-v1") || "[]")[0][6]).toBe("Pending");
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]")[0].status).toBe("Pending");
  });

  it("blocks transfer of dispatched or rejected slabs", () => {
    const s = storage();
    const snapshot = { transferId: "TRF-13", itemId: "SLB-13", from: "Rack A1", to: "Warehouse B", date: "01 Jan 2027", user: "Owner" };
    const transferRows = [["TRF-13", "SLB-13", "Rack A1", "Warehouse B", "01 Jan 2027", "Owner", "Pending", "Pending"]];
    const slabRows = [["SLB-13", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Dispatched", "—", "—", "—", "—", "Rack A1"]];
    const approvals = [{ id: "APR-13", type: "Stock transfer", entity: "TRF-13", detail: "Transfer", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryTransfer: snapshot }];
    s.setItem("stonexa-module-stockTransfer-v1", JSON.stringify(transferRows));
    s.setItem("stonexa-module-slabInventory-v1", JSON.stringify(slabRows));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    expect(() => decideStockTransfer(s, snapshot, approvals, "Approved")).toThrow(/terminal stock state/i);
    expect(readInventoryMovements(s)).toHaveLength(0);
  });

  it("updates Block Yard location when a block transfer is approved", () => {
    const s = storage();
    const snapshot = { transferId: "TRF-12", itemId: "BLK-12", from: "Yard A", to: "Yard B", date: "01 Jan 2027", user: "Owner" };
    const transferRows = [["TRF-12", "BLK-12", "Yard A", "Yard B", "01 Jan 2027", "Owner", "Pending", "Pending"]];
    const blockRows = [["BLK-12", "Black Galaxy", "10.0", "Available", "Yard A · Bay 02"]];
    const approvals = [{ id: "APR-12", type: "Stock transfer", entity: "TRF-12", detail: "Transfer", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryTransfer: snapshot }];
    s.setItem("stonexa-module-stockTransfer-v1", JSON.stringify(transferRows));
    s.setItem("stonexa-module-blockYard-v1", JSON.stringify(blockRows));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    decideStockTransfer(s, snapshot, approvals, "Approved");
    expect(JSON.parse(s.getItem("stonexa-module-blockYard-v1") || "[]")[0][4]).toBe("Yard B");
    expect(readInventoryMovements(s).map(row => row.movement)).toEqual(["OUT", "IN"]);
  });

  it("rejects stock transfer requests without inventory movement", () => {
    const s = storage();
    const snapshot = { transferId: "TRF-11", itemId: "BLK-11", from: "Yard A", to: "Yard B", date: "01 Jan 2027", user: "Owner" };
    const transferRows = [["TRF-11", "BLK-11", "Yard A", "Yard B", "01 Jan 2027", "Owner", "Pending", "Pending"]];
    const approvals = [{ id: "APR-11", type: "Stock transfer", entity: "TRF-11", detail: "Transfer", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryTransfer: snapshot }];
    s.setItem("stonexa-module-stockTransfer-v1", JSON.stringify(transferRows));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    decideStockTransfer(s, snapshot, approvals, "Rejected");
    expect(JSON.parse(s.getItem("stonexa-module-stockTransfer-v1") || "[]")[0][6]).toBe("Rejected");
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]")[0].status).toBe("Rejected");
    expect(readInventoryMovements(s)).toHaveLength(0);
  });

  it("approves a negative stock adjustment by marking an available slab Adjusted Out", () => {
    const s = storage();
    const snapshot = { adjustmentId: "ADJ-9", itemId: "SLB-9", reason: "Damage", quantityChange: -1, unit: "pc" as const, date: "01 Jan 2027" };
    const adjustments = [["ADJ-9", "01 Jan 2027", "SLB-9", "Damage", "-1 pc", "Pending"]];
    const slabs = [["SLB-9", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Available", "—", "—", "—", "—", "Rack A1"]];
    const approvals = [{ id: "APR-9", type: "Stock adjustment", entity: "ADJ-9", detail: "Damage", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryAdjustment: snapshot }];
    s.setItem("stonexa-module-stockAdjustment-v1", JSON.stringify(adjustments));
    s.setItem("stonexa-module-slabInventory-v1", JSON.stringify(slabs));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    decideStockAdjustment(s, snapshot, approvals, "Approved");
    expect(JSON.parse(s.getItem("stonexa-module-slabInventory-v1") || "[]")[0][5]).toBe("Adjusted Out");
    expect(JSON.parse(s.getItem("stonexa-module-stockAdjustment-v1") || "[]")[0][5]).toBe("Approved");
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]")[0].status).toBe("Approved");
    expect(readInventoryMovements(s).map(row => [row.movement, row.quantity])).toEqual([["ADJUST", -1]]);
  });

  it("restores an Adjusted Out block with a positive one-piece adjustment", () => {
    const s = storage();
    const snapshot = { adjustmentId: "ADJ-10", itemId: "BLK-10", reason: "Count correction", quantityChange: 1, unit: "pc" as const, date: "01 Jan 2027" };
    const adjustments = [["ADJ-10", "01 Jan 2027", "BLK-10", "Count correction", "+1 pc", "Pending"]];
    const blocks = [["BLK-10", "Black Galaxy", "10.0", "Adjusted Out", "Yard A"]];
    const approvals = [{ id: "APR-10", type: "Stock adjustment", entity: "ADJ-10", detail: "Restore", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryAdjustment: snapshot }];
    s.setItem("stonexa-module-stockAdjustment-v1", JSON.stringify(adjustments));
    s.setItem("stonexa-module-blockYard-v1", JSON.stringify(blocks));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    decideStockAdjustment(s, snapshot, approvals, "Approved");
    expect(JSON.parse(s.getItem("stonexa-module-blockYard-v1") || "[]")[0][3]).toBe("Available");
    expect(readInventoryMovements(s).map(row => [row.movement, row.quantity])).toEqual([["ADJUST", 1]]);
  });

  it("rejects a stock adjustment without changing inventory", () => {
    const s = storage();
    const snapshot = { adjustmentId: "ADJ-12", itemId: "SLB-12", reason: "Damage", quantityChange: -1, unit: "pc" as const, date: "01 Jan 2027" };
    const adjustments = [["ADJ-12", "01 Jan 2027", "SLB-12", "Damage", "-1 pc", "Pending"]];
    const approvals = [{ id: "APR-12", type: "Stock adjustment", entity: "ADJ-12", detail: "Damage", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryAdjustment: snapshot }];
    s.setItem("stonexa-module-stockAdjustment-v1", JSON.stringify(adjustments));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    decideStockAdjustment(s, snapshot, approvals, "Rejected");
    expect(JSON.parse(s.getItem("stonexa-module-stockAdjustment-v1") || "[]")[0][5]).toBe("Rejected");
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]")[0].status).toBe("Rejected");
    expect(readInventoryMovements(s)).toHaveLength(0);
  });

  it("rejects stock adjustment quantities other than exactly one piece", () => {
    const s = storage();
    const snapshot = { adjustmentId: "ADJ-14", itemId: "SLB-14", reason: "Count", quantityChange: -2, unit: "pc" as const, date: "01 Jan 2027" };
    expect(() => decideStockAdjustment(s, snapshot, [], "Approved")).toThrow(/exactly 1 pc/i);
  });

  it("fails closed when a positive adjustment does not restore an Adjusted Out item", () => {
    const s = storage();
    const snapshot = { adjustmentId: "ADJ-11", itemId: "SLB-11", reason: "Count correction", quantityChange: 1, unit: "pc" as const, date: "01 Jan 2027" };
    const adjustments = [["ADJ-11", "01 Jan 2027", "SLB-11", "Count correction", "+1 pc", "Pending"]];
    const slabs = [["SLB-11", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Available", "—", "—", "—", "—", "Rack A1"]];
    const approvals = [{ id: "APR-11", type: "Stock adjustment", entity: "ADJ-11", detail: "Restore", status: "Pending", at: "2027-01-01T00:00:00.000Z", inventoryAdjustment: snapshot }];
    s.setItem("stonexa-module-stockAdjustment-v1", JSON.stringify(adjustments));
    s.setItem("stonexa-module-slabInventory-v1", JSON.stringify(slabs));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    expect(() => decideStockAdjustment(s, snapshot, approvals, "Approved")).toThrow(/previously marked Adjusted Out/i);
    expect(readInventoryMovements(s)).toHaveLength(0);
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]")[0].status).toBe("Pending");
  });

  it("commits accounting voucher, ledger row and balanced journal atomically", () => {
    const s = storage();
    const entry = createJournalEntry({ sourceId: "PY-0065", sourceModule: "payroll", type: "Salary payment", date: "2027-01-01", description: "Salary payment: Suresh", lines: [{ account: "Expense - Salary", debit: 28800, credit: 0 }, { account: "Cash / Bank", debit: 0, credit: 28800 }] });
    const result = commitJournalEntryWithChanges(s, {
      "stonexa-module-accounting-v1": '[["PY-0065","Suresh","Salary payment","₹28,800","Bank transfer","01 Jan 2027","Posted"]]',
      "stonexa-module-ledger-v1": '[["01 Jan 2027","Suresh (Expense)","₹28,800","—","₹28,800","Pending","PY-0065","28800"]]',
    }, entry);
    expect(result).toEqual({ ok: true, duplicate: false });
    expect(JSON.parse(s.getItem("stonexa-module-accounting-v1") || "[]")).toHaveLength(1);
    expect(JSON.parse(s.getItem("stonexa-module-ledger-v1") || "[]")).toHaveLength(1);
    expect(readJournal(s)).toHaveLength(1);
    const duplicate = commitJournalEntryWithChanges(s, { "stonexa-module-accounting-v1": "[]" }, entry);
    expect(duplicate).toEqual({ ok: false, duplicate: true });
    expect(JSON.parse(s.getItem("stonexa-module-accounting-v1") || "[]")).toHaveLength(1);
  });

  it("blocks journal posting when stored journal IDs are duplicated", () => {
    const s = storage();
    const existing = createJournalEntry({ sourceId: "OLD-1", sourceModule: "accounting", type: "Payment", date: "2027-01-01", description: "Old", lines: [{ account: "Payable", debit: 100, credit: 0 }, { account: "Bank", debit: 0, credit: 100 }] });
    s.setItem("stonexa-accounting-journal-v1", JSON.stringify([existing, existing]));
    const next = createJournalEntry({ sourceId: "NEW-1", sourceModule: "accounting", type: "Payment", date: "2027-01-02", description: "New", lines: [{ account: "Payable", debit: 50, credit: 0 }, { account: "Bank", debit: 0, credit: 50 }] });
    expect(() => postJournalEntry(s, next)).toThrow(/duplicate journal IDs/i);
    expect(JSON.parse(s.getItem("stonexa-accounting-journal-v1") || "[]")).toHaveLength(2);
  });

  it("blocks journal posting when a stored reversal points to a missing journal", () => {
    const s = storage();
    const reversal = createJournalEntry({ sourceId: "REV-OLD", sourceModule: "accounting", type: "REVERSAL", date: "2027-01-01", description: "Broken reversal", reverses: "MISSING", lines: [{ account: "Bank", debit: 100, credit: 0 }, { account: "Payable", debit: 0, credit: 100 }] });
    s.setItem("stonexa-accounting-journal-v1", JSON.stringify([reversal]));
    const next = createJournalEntry({ sourceId: "NEW-2", sourceModule: "accounting", type: "Payment", date: "2027-01-02", description: "New", lines: [{ account: "Payable", debit: 50, credit: 0 }, { account: "Bank", debit: 0, credit: 50 }] });
    expect(() => postJournalEntry(s, next)).toThrow(/invalid or ambiguous reversal reference/i);
    expect(JSON.parse(s.getItem("stonexa-accounting-journal-v1") || "[]")).toHaveLength(1);
  });

  it("rolls back accounting and ledger rows if journal transaction storage fails", () => {
    const s = storage();
    s.setItem("stonexa-module-accounting-v1", '[["OLD","Voucher"]]');
    s.setItem("stonexa-module-ledger-v1", '[["OLD","Ledger"]]');
    const originalAccounting = s.getItem("stonexa-module-accounting-v1");
    const originalLedger = s.getItem("stonexa-module-ledger-v1");
    let writes = 0;
    const broken = {
      get length() { return s.length; }, clear: () => s.clear(), key: (i: number) => s.key(i),
      getItem: (k: string) => s.getItem(k), removeItem: (k: string) => s.removeItem(k),
      setItem: (k: string, v: string) => { writes += 1; if (writes === 2) throw new Error("quota"); s.setItem(k, v); },
    } as Storage;
    const entry = createJournalEntry({ sourceId: "V-2", sourceModule: "accounting", type: "Payment", date: "2027-01-01", description: "Payment", lines: [{ account: "Payable", debit: 100, credit: 0 }, { account: "Bank", debit: 0, credit: 100 }] });
    expect(() => commitJournalEntryWithChanges(broken, {
      "stonexa-module-accounting-v1": '[["V-2","Supplier","Payment","₹100","NEFT","01 Jan 2027","Posted"]]',
      "stonexa-module-ledger-v1": '[["01 Jan 2027","Supplier","₹100","—","₹100","Pending","V-2","100"]]',
    }, entry)).toThrow();
    expect(s.getItem("stonexa-module-accounting-v1")).toBe(originalAccounting);
    expect(s.getItem("stonexa-module-ledger-v1")).toBe(originalLedger);
    expect(readJournal(s)).toHaveLength(0);
  });

  it("requires traceable source, item, unit and reason for inventory movements", () => {
    expect(() => createInventoryMovementEntry({ sourceId: "", itemId: "SLB-1", movement: "OUT", quantity: 1, unit: "sqft", reason: "Dispatch" })).toThrow(/source ID/i);
    expect(() => createInventoryMovementEntry({ sourceId: "SO-1", itemId: "SLB-1", movement: "OUT", quantity: 1, unit: "sqft", reason: " " })).toThrow(/reason/i);
    expect(() => createInventoryMovementEntry({ sourceId: "SO-1", itemId: "SLB-1", movement: "OUT", quantity: 1, unit: "", reason: "Dispatch" })).toThrow(/unit/i);
  });

  it("refuses to reverse a movement that is not present in the stored ledger", () => {
    const s = storage();
    const fabricated = createInventoryMovementEntry({ sourceId: "FAKE-1", itemId: "SLB-1", movement: "OUT", quantity: 1, unit: "sqft", reason: "Unposted movement" });
    expect(() => reverseInventoryMovement(s, fabricated)).toThrow(/not found in the stored ledger/i);
    expect(readInventoryMovements(s)).toHaveLength(0);
  });

  it('records and reverses inventory movement exactly once', () => {
    const s = storage(); const move = postInventoryMovement(s, { sourceId: 'DISP-1', itemId: 'SLAB-1', movement: 'OUT', quantity: 12, unit: 'sqft', reason: 'Dispatch' });
    expect(reverseInventoryMovement(s, move).movement).toBe('IN'); expect(readInventoryMovements(s)).toHaveLength(2);
    expect(() => reverseInventoryMovement(s, move)).toThrow(/already been reversed/);
    const adjust = postInventoryMovement(s, { sourceId: 'QC-1', itemId: 'SLAB-2', movement: 'ADJUST', quantity: 1, unit: 'slab', reason: 'QC status' });
    expect(reverseInventoryMovement(s, adjust).quantity).toBe(-1);
  });

  it('builds a purchase return OUT movement and an exact IN reversal', () => {
    const out = createInventoryMovementEntry({ sourceId: 'PUR-1:RETURN-1', itemId: 'BLK-1', movement: 'OUT', quantity: 2.5, unit: 'TON', from: 'Yard A · Bay 01', reason: 'Purchase return' });
    const back = reverseInventoryMovementEntry(out);
    expect(out).toMatchObject({ sourceId: 'PUR-1:RETURN-1', itemId: 'BLK-1', movement: 'OUT', quantity: 2.5, unit: 'TON' });
    expect(back).toMatchObject({ itemId: 'BLK-1', movement: 'IN', quantity: 2.5, reverses: out.id, to: 'Yard A · Bay 01' });
    expect(() => createInventoryMovementEntry({ sourceId: 'X', itemId: '', movement: 'OUT', quantity: 1, unit: 'TON', reason: 'Return' })).toThrow();
  });

  it('commits stock rows and movement journal together', () => {
    const s = storage();
    commitInventoryMovementWithRows(s, 'stonexa-stock-v1', [['SLAB-1', 'Dispatched']], { sourceId: 'SO-2', itemId: 'SLAB-1', movement: 'OUT', quantity: 8, unit: 'sqft', reason: 'Dispatch' });
    expect(s.getItem('stonexa-stock-v1')).toContain('Dispatched'); expect(readInventoryMovements(s)).toHaveLength(1);
  });
  it("commits purchase draft, Block Yard rows and all inward movements atomically", () => {
    const s = storage();
    const movements = commitInventoryMovementsWithChanges(s, {
      "stonexa-block-purchase-drafts-v1": JSON.stringify([{ id: "PUR-1", status: "Inwarded" }]),
      "stonexa-module-blockYard-v1": JSON.stringify([["BLK-1", "Granite"], ["BLK-2", "Granite"]]),
    }, [
      { sourceId: "PUR-1", itemId: "BLK-1", movement: "IN", quantity: 4.5, unit: "TON", to: "Yard A", reason: "Purchase inward" },
      { sourceId: "PUR-1", itemId: "BLK-2", movement: "IN", quantity: 5.5, unit: "TON", to: "Yard A", reason: "Purchase inward" },
    ]);
    expect(movements).toHaveLength(2);
    expect(JSON.parse(s.getItem("stonexa-block-purchase-drafts-v1") || "[]")[0].status).toBe("Inwarded");
    expect(JSON.parse(s.getItem("stonexa-module-blockYard-v1") || "[]")).toHaveLength(2);
    expect(readInventoryMovements(s).map(row => row.itemId)).toEqual(["BLK-1", "BLK-2"]);
  });

  it("rejects an existing or intra-batch duplicate without changing purchase or yard rows", () => {
    const s = storage();
    postInventoryMovement(s, { sourceId: "PUR-1", itemId: "BLK-1", movement: "IN", quantity: 4, unit: "TON", reason: "Existing inward" });
    s.setItem("stonexa-block-purchase-drafts-v1", '[{"id":"PUR-1","status":"Draft"}]');
    s.setItem("stonexa-module-blockYard-v1", '[["OLD","Granite"]]');
    const changes = {
      "stonexa-block-purchase-drafts-v1": '[{"id":"PUR-1","status":"Inwarded"}]',
      "stonexa-module-blockYard-v1": '[["BLK-1","Granite"]]',
    };
    expect(() => commitInventoryMovementsWithChanges(s, changes, [
      { sourceId: "PUR-1", itemId: "BLK-1", movement: "IN", quantity: 4, unit: "TON", reason: "Duplicate" },
    ])).toThrow(/Duplicate inventory movement/);
    expect(() => commitInventoryMovementsWithChanges(s, changes, [
      { sourceId: "PUR-2", itemId: "BLK-2", movement: "IN", quantity: 2, unit: "TON", reason: "First" },
      { sourceId: "PUR-2", itemId: "BLK-2", movement: "IN", quantity: 2, unit: "TON", reason: "Duplicate" },
    ])).toThrow(/Duplicate inventory movement/);
    expect(s.getItem("stonexa-block-purchase-drafts-v1")).toContain('"Draft"');
    expect(s.getItem("stonexa-module-blockYard-v1")).toContain('"OLD"');
    expect(readInventoryMovements(s)).toHaveLength(1);
  });

  it("rolls back all inward rows when a batch storage write fails", () => {
    const s = storage();
    s.setItem("stonexa-block-purchase-drafts-v1", '[{"id":"PUR-1","status":"Draft"}]');
    s.setItem("stonexa-module-blockYard-v1", '[["OLD","Granite"]]');
    const originalDraft = s.getItem("stonexa-block-purchase-drafts-v1");
    const originalYard = s.getItem("stonexa-module-blockYard-v1");
    let writes = 0;
    const broken = {
      get length() { return s.length; }, clear: () => s.clear(), key: (i: number) => s.key(i),
      getItem: (k: string) => s.getItem(k), removeItem: (k: string) => s.removeItem(k),
      setItem: (k: string, v: string) => { writes += 1; if (writes === 2) throw new Error("quota"); s.setItem(k, v); },
    } as Storage;
    expect(() => commitInventoryMovementsWithChanges(broken, {
      "stonexa-block-purchase-drafts-v1": '[{"id":"PUR-1","status":"Inwarded"}]',
      "stonexa-module-blockYard-v1": '[["BLK-1","Granite"]]',
    }, [{ sourceId: "PUR-1", itemId: "BLK-1", movement: "IN", quantity: 4, unit: "TON", reason: "Purchase inward" }])).toThrow();
    expect(s.getItem("stonexa-block-purchase-drafts-v1")).toBe(originalDraft);
    expect(s.getItem("stonexa-module-blockYard-v1")).toBe(originalYard);
    expect(readInventoryMovements(s)).toHaveLength(0);
  });

  it('rolls back earlier keys when a later write fails', () => {
    const s = storage(); s.setItem('a', '1'); let writes = 0;
    const broken = { ...s, get length() { return s.length; }, key: (i: number) => s.key(i), getItem: (k: string) => s.getItem(k), removeItem: (k: string) => s.removeItem(k), setItem: (k: string, v: string) => { writes += 1; if (writes === 2) throw new Error('quota'); s.setItem(k, v); } } as Storage;
    expect(() => commitStorageTransaction(broken, { a: '2', b: '3' }, 'test', 'T-1')).toThrow(); expect(s.getItem('a')).toBe('1');
  });
});


describe("bank statement matching", () => {
  const entry = (id: string, amount: number, bankAccount = "Bank - HDFC"): ReturnType<typeof createJournalEntry> =>
    createJournalEntry({ sourceId: id, sourceModule: "accounting", type: "GENERAL", date: "2027-01-01", description: id,
      lines: amount > 0
        ? [{ account: bankAccount, debit: amount, credit: 0 }, { account: "Sales", debit: 0, credit: amount }]
        : [{ account: "Expense", debit: -amount, credit: 0 }, { account: bankAccount, debit: 0, credit: -amount }],
    });

  it("matches positive statement credits to bank debits and negative debits to bank credits", () => {
    const credit = entry("BANK-IN", 2500);
    const debit = entry("BANK-OUT", -900);
    expect(findBankStatementMatch([credit, debit], 2500)).toBe(credit.id);
    expect(findBankStatementMatch([credit, debit], -900)).toBe(debit.id);
  });

  it("does not match an expense or cash line when the bank line has the opposite sign", () => {
    const expense = createJournalEntry({ sourceId: "EXP-ONLY", sourceModule: "accounting", type: "EXPENSE", date: "2027-01-01", description: "Expense",
      lines: [{ account: "Factory Expenses", debit: 500, credit: 0 }, { account: "Bank - HDFC", debit: 0, credit: 500 }] });
    expect(findBankStatementMatch([expense], 500)).toBeNull();
    expect(findBankStatementMatch([expense], -500)).toBe(expense.id);
  });

  it("refuses ambiguous matches and prevents reusing an already matched journal", () => {
    const first = entry("BANK-A", 1000);
    const second = entry("BANK-B", 1000);
    expect(findBankStatementMatch([first, second], 1000)).toBeNull();
    expect(findBankStatementMatch([first, second], 1000, [first.id])).toBe(second.id);
    expect(findBankStatementMatch([first, second], 1000, [first.id, second.id])).toBeNull();
  });

  it("ignores non-bank accounts even when their debit/credit amount matches", () => {
    const nonBank = createJournalEntry({ sourceId: "CASH-ONLY", sourceModule: "accounting", type: "GENERAL", date: "2027-01-01", description: "Cash",
      lines: [{ account: "Cash", debit: 300, credit: 0 }, { account: "Sales", debit: 0, credit: 300 }] });
    expect(findBankStatementMatch([nonBank], 300)).toBeNull();
  });
});


describe("signed inventory adjustments", () => {
  it("accepts positive and negative ADJUST quantities but rejects zero and negative IN/OUT", () => {
    expect(createInventoryMovementEntry({ sourceId: "ADJ-UP", itemId: "SLAB-1", movement: "ADJUST", quantity: 5, unit: "sqft", reason: "Count increase" }).quantity).toBe(5);
    expect(createInventoryMovementEntry({ sourceId: "ADJ-DOWN", itemId: "SLAB-1", movement: "ADJUST", quantity: -3, unit: "sqft", reason: "Count decrease" }).quantity).toBe(-3);
    expect(() => createInventoryMovementEntry({ sourceId: "ADJ-ZERO", itemId: "SLAB-1", movement: "ADJUST", quantity: 0, unit: "sqft", reason: "No change" })).toThrow(/non-zero signed quantity/);
    expect(() => createInventoryMovementEntry({ sourceId: "OUT-NEG", itemId: "SLAB-1", movement: "OUT", quantity: -3, unit: "sqft", reason: "Invalid out" })).toThrow(/positive quantity/);
  });

  it("reverses positive and negative adjustments with the exact opposite sign", () => {
    const increase = createInventoryMovementEntry({ sourceId: "ADJ-UP-2", itemId: "BLK-1", movement: "ADJUST", quantity: 4, unit: "pcs", reason: "Count correction" });
    const decrease = createInventoryMovementEntry({ sourceId: "ADJ-DOWN-2", itemId: "BLK-1", movement: "ADJUST", quantity: -2, unit: "pcs", reason: "Count correction" });
    expect(reverseInventoryMovementEntry(increase).quantity).toBe(-4);
    expect(reverseInventoryMovementEntry(decrease).quantity).toBe(2);
  });

  it("records a negative adjustment and its reversal in the movement ledger", () => {
    const s = storage();
    const down = postInventoryMovement(s, { sourceId: "ADJ-POST-1", itemId: "SLAB-1", movement: "ADJUST", quantity: -7, unit: "sqft", reason: "Physical count shortfall" });
    expect(readInventoryMovements(s)[0].quantity).toBe(-7);
    const inverse = reverseInventoryMovement(s, down);
    expect(inverse.quantity).toBe(7);
    expect(readInventoryMovements(s)).toHaveLength(2);
  });
  it("tracks active state through reversal-of-reversal chains for journals and inventory", () => {
    const originalJournal = createJournalEntry({
      sourceId: "REV-CHAIN-J", sourceModule: "test", type: "PURCHASE", date: "2027-01-01", description: "Original",
      lines: [{ account: "Inventory", debit: 100, credit: 0 }, { account: "Payable", debit: 0, credit: 100 }],
    });
    const journalReversal = reverseJournalEntry(originalJournal);
    const journalRestore = reverseJournalEntry(journalReversal);
    expect(isEffectivelyReversed([originalJournal, journalReversal], originalJournal.id)).toBe(true);
    expect(isEffectivelyReversed([originalJournal, journalReversal, journalRestore], originalJournal.id)).toBe(false);

    const originalMove = createInventoryMovementEntry({
      sourceId: "REV-CHAIN-I", itemId: "BLK-1", movement: "IN", quantity: 5, unit: "TON", reason: "Original inward",
    });
    const movementReversal = reverseInventoryMovementEntry(originalMove);
    const movementRestore = reverseInventoryMovementEntry(movementReversal);
    expect(isEffectivelyReversed([originalMove, movementReversal], originalMove.id)).toBe(true);
    expect(isEffectivelyReversed([originalMove, movementReversal, movementRestore], originalMove.id)).toBe(false);
  });

  it("rejects cyclic reversal chains instead of silently treating them as active", () => {
    const rows = [{ id: "A", reverses: "B" }, { id: "B", reverses: "A" }];
    expect(() => isEffectivelyReversed(rows, "A")).toThrow(/cycle/i);
  });

  it("rejects cyclic stored journal chains before posting and leaves storage unchanged", () => {
    const s = storage();
    const original = createJournalEntry({
      sourceId: "CYCLE-A", sourceModule: "test", type: "PURCHASE", date: "2027-01-02", description: "Cycle A",
      lines: [{ account: "Inventory", debit: 100, credit: 0 }, { account: "Payable", debit: 0, credit: 100 }],
    });
    const reversal = createJournalEntry({
      sourceId: "CYCLE-B", sourceModule: "test", type: "REVERSAL", date: "2027-01-02", description: "Cycle B",
      reverses: original.id,
      lines: [{ account: "Payable", debit: 100, credit: 0 }, { account: "Inventory", debit: 0, credit: 100 }],
    });
    const cyclicOriginal = { ...original, reverses: reversal.id };
    s.setItem("stonexa-accounting-journal-v1", JSON.stringify([cyclicOriginal, reversal]));
    const before = s.getItem("stonexa-accounting-journal-v1");
    const next = createJournalEntry({
      sourceId: "CYCLE-C", sourceModule: "test", type: "PURCHASE", date: "2027-01-02", description: "Next entry",
      lines: [{ account: "Inventory", debit: 50, credit: 0 }, { account: "Payable", debit: 0, credit: 50 }],
    });
    expect(() => postJournalEntry(s, next)).toThrow(/cyclic reversal chain/i);
    expect(s.getItem("stonexa-accounting-journal-v1")).toBe(before);
  });
  it("posts safely with a 5,000-entry reversal chain without recursive traversal", () => {
    const s = storage();
    const rows = Array.from({ length: 5000 }, (_, index) => ({
      ...createJournalEntry({
        sourceId: `LONG-${index}`, sourceModule: "test", type: index ? "REVERSAL" : "PURCHASE",
        date: "2027-01-02", description: `Long chain ${index}`,
        lines: [{ account: "Inventory", debit: 100, credit: 0 }, { account: "Payable", debit: 0, credit: 100 }],
      }),
      ...(index > 0 ? { reverses: `LONG-ID-${index - 1}` } : {}),
      id: `LONG-ID-${index}`,
    }));
    s.setItem("stonexa-accounting-journal-v1", JSON.stringify(rows));
    const next = createJournalEntry({
      sourceId: "LONG-CHAIN-NEXT", sourceModule: "test", type: "PURCHASE", date: "2027-01-02",
      description: "Next entry",
      lines: [{ account: "Inventory", debit: 50, credit: 0 }, { account: "Payable", debit: 0, credit: 50 }],
    });
    expect(postJournalEntry(s, next).ok).toBe(true);
  });

});


describe("stock approval identity integrity", () => {
  it("rejects duplicate approval IDs before approving a stock transfer", () => {
    const s = storage();
    const snapshot = { transferId: "TRF-APR-ID", itemId: "BLK-APR-ID", from: "Yard A", to: "Yard B", date: "01 Jan 2027", user: "Owner" };
    const transfer = [["TRF-APR-ID", "BLK-APR-ID", "Yard A", "Yard B", "01 Jan 2027", "Owner", "Pending", "Pending"]];
    const approvals = [
      { id: "APR-SHARED", type: "Stock transfer", entity: "TRF-APR-ID", detail: "Transfer", status: "Pending", at: "2027-01-01T00:00:00.000Z" },
      { id: "APR-SHARED", type: "Other", entity: "OTHER", detail: "Other approval", status: "Pending", at: "2027-01-01T00:00:00.000Z" },
    ];
    s.setItem("stonexa-module-stockTransfer-v1", JSON.stringify(transfer));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    s.setItem("stonexa-module-blockYard-v1", JSON.stringify([["BLK-APR-ID", "Black Galaxy", "10", "Available", "Yard A"]]));
    expect(() => decideStockTransfer(s, snapshot, approvals, "Approved")).toThrow(/duplicate approval IDs/i);
    expect(JSON.parse(s.getItem("stonexa-module-stockTransfer-v1") || "[]")[0][6]).toBe("Pending");
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]").every((row: { status: string }) => row.status === "Pending")).toBe(true);
    expect(readInventoryMovements(s)).toHaveLength(0);
  });

  it("rejects duplicate stock adjustment rows before approval", () => {
    const s = storage();
    const snapshot = { adjustmentId: "ADJ-DUP-ID", itemId: "SLB-DUP-ID", reason: "Count correction", quantityChange: -1, unit: "pc" as const, date: "01 Jan 2027" };
    const adjustment = ["ADJ-DUP-ID", "01 Jan 2027", "SLB-DUP-ID", "Count correction", "-1 pc", "Pending"];
    const approvals = [{ id: "APR-ADJ-DUP-ID", type: "Stock adjustment", entity: "ADJ-DUP-ID", detail: "Damage", status: "Pending", at: "2027-01-01T00:00:00.000Z" }];
    s.setItem("stonexa-module-stockAdjustment-v1", JSON.stringify([adjustment, adjustment]));
    s.setItem("stonexa-module-slabInventory-v1", JSON.stringify([["SLB-DUP-ID", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Available", "—", "—", "—", "—", "Rack A1"]]));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    expect(() => decideStockAdjustment(s, snapshot, approvals, "Approved")).toThrow(/exactly one adjustment row/i);
    expect(JSON.parse(s.getItem("stonexa-module-stockAdjustment-v1") || "[]")).toHaveLength(2);
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]")[0].status).toBe("Pending");
    expect(readInventoryMovements(s)).toHaveLength(0);
  });

  it("fails closed when a stock adjustment item ID matches duplicate slab or block inventory rows", () => {
    const scenarios = [
      {
        itemId: "SLB-ADJ-DUP",
        inventoryKey: "stonexa-module-slabInventory-v1",
        inventoryRow: ["SLB-ADJ-DUP", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Available", "—", "—", "—", "—", "Rack A1"],
      },
      {
        itemId: "BLK-ADJ-DUP",
        inventoryKey: "stonexa-module-blockYard-v1",
        inventoryRow: ["BLK-ADJ-DUP", "Black Galaxy", "10", "Available", "Yard A"],
      },
    ];
    for (const scenario of scenarios) {
      const s = storage();
      const snapshot = { adjustmentId: "ADJ-" + scenario.itemId, itemId: scenario.itemId, reason: "Count correction", quantityChange: -1, unit: "pc" as const, date: "01 Jan 2027" };
      const adjustments = [[snapshot.adjustmentId, snapshot.date, scenario.itemId, snapshot.reason, "-1 pc", "Pending"]];
      const approvals = [{ id: "APR-" + scenario.itemId, type: "Stock adjustment", entity: snapshot.adjustmentId, detail: "Count correction", status: "Pending", at: "2027-01-01T00:00:00.000Z" }];
      const duplicateInventory = [scenario.inventoryRow, [...scenario.inventoryRow]];
      s.setItem("stonexa-module-stockAdjustment-v1", JSON.stringify(adjustments));
      s.setItem(scenario.inventoryKey, JSON.stringify(duplicateInventory));
      s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
      const beforeInventory = s.getItem(scenario.inventoryKey);

      expect(() => decideStockAdjustment(s, snapshot, approvals, "Approved")).toThrow(/exactly one inventory row/i);
      expect(s.getItem(scenario.inventoryKey)).toBe(beforeInventory);
      expect(JSON.parse(s.getItem("stonexa-module-stockAdjustment-v1") || "[]")[0][5]).toBe("Pending");
      expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]")[0].status).toBe("Pending");
      expect(readInventoryMovements(s)).toHaveLength(0);
    }
  });

  it("rejects duplicate approval IDs before approving a stock adjustment", () => {
    const s = storage();
    const snapshot = { adjustmentId: "ADJ-APR-ID", itemId: "SLB-APR-ID", reason: "Damage", quantityChange: -1, unit: "pc" as const, date: "01 Jan 2027" };
    const adjustments = [["ADJ-APR-ID", "01 Jan 2027", "SLB-APR-ID", "Damage", "-1 pc", "Pending"]];
    const approvals = [
      { id: "APR-SHARED-ADJ", type: "Stock adjustment", entity: "ADJ-APR-ID", detail: "Damage", status: "Pending", at: "2027-01-01T00:00:00.000Z" },
      { id: "APR-SHARED-ADJ", type: "Other", entity: "OTHER", detail: "Other", status: "Pending", at: "2027-01-01T00:00:00.000Z" },
    ];
    s.setItem("stonexa-module-stockAdjustment-v1", JSON.stringify(adjustments));
    s.setItem("stonexa-module-slabInventory-v1", JSON.stringify([["SLB-APR-ID", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Available", "—", "—", "—", "—", "Rack A1"]]));
    s.setItem("stonexa-approvals-v1", JSON.stringify(approvals));
    expect(() => decideStockAdjustment(s, snapshot, approvals, "Approved")).toThrow(/duplicate approval IDs/i);
    expect(JSON.parse(s.getItem("stonexa-module-stockAdjustment-v1") || "[]")[0][5]).toBe("Pending");
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]").every((row: { status: string }) => row.status === "Pending")).toBe(true);
    expect(readInventoryMovements(s)).toHaveLength(0);
  });
});


describe("inventory movement ledger identity integrity", () => {
  const movement = { id: "MOVE-DUP", sourceId: "SRC-1", itemId: "BLK-1", movement: "IN" as const, quantity: 2, unit: "TON", reason: "Purchase inward", createdAt: "2027-01-01T00:00:00.000Z" };

  it("rejects new movement posting when stored movement IDs are duplicated", () => {
    const s = storage();
    s.setItem("stonexa-inventory-movements-v1", JSON.stringify([movement, { ...movement, sourceId: "SRC-2", itemId: "BLK-2" }]));
    expect(() => postInventoryMovement(s, { sourceId: "SRC-3", itemId: "BLK-3", movement: "IN", quantity: 1, unit: "TON", reason: "Inward" })).toThrow(/duplicate movement IDs/i);
    expect(readInventoryMovements(s)).toHaveLength(2);
  });

  it("refuses to reverse an ambiguous duplicate movement ID", () => {
    const s = storage();
    s.setItem("stonexa-inventory-movements-v1", JSON.stringify([movement, { ...movement, sourceId: "SRC-2", itemId: "BLK-2" }]));
    expect(() => reverseInventoryMovement(s, movement)).toThrow(/duplicate movement IDs/i);
    expect(readInventoryMovements(s)).toHaveLength(2);
  });

  it("rejects an inventory batch without changing related rows when the ledger identity is corrupt", () => {
    const s = storage();
    s.setItem("stonexa-inventory-movements-v1", JSON.stringify([movement, { ...movement, sourceId: "SRC-2", itemId: "BLK-2" }]));
    s.setItem("stonexa-module-blockYard-v1", '[["BLK-OLD","Granite"]]');
    expect(() => commitInventoryMovementsWithChanges(s, {
      "stonexa-module-blockYard-v1": '[["BLK-NEW","Granite"]]',
    }, [{ sourceId: "SRC-3", itemId: "BLK-3", movement: "IN", quantity: 1, unit: "TON", reason: "Inward" }])).toThrow(/duplicate movement IDs/i);
    expect(s.getItem("stonexa-module-blockYard-v1")).toContain("BLK-OLD");
    expect(readInventoryMovements(s)).toHaveLength(2);
  });

  it("rejects stored movement rows with missing identity fields", () => {
    const s = storage();
    s.setItem("stonexa-inventory-movements-v1", JSON.stringify([{ ...movement, id: " " }]));
    expect(() => postInventoryMovement(s, { sourceId: "SRC-3", itemId: "BLK-3", movement: "IN", quantity: 1, unit: "TON", reason: "Inward" })).toThrow(/missing or invalid movement identity/i);
    expect(readInventoryMovements(s)).toHaveLength(1);
  });
});
