import { describe, expect, it } from 'vitest';
import { commitStorageTransaction, commitInventoryMovementWithRows, commitInventoryMovementsWithChanges, commitJournalEntryWithChanges, createJournalEntry, postJournalEntry, postInventoryMovement, readInventoryMovements, readJournal, reverseInventoryMovement, createInventoryMovementEntry, reverseInventoryMovementEntry, reverseJournalEntry, validateJournalLines, journalEntryForVoucher, findBankStatementMatch } from './erpTransactions';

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
  it('posts balanced journal once and reverses debit/credit sides', () => {
    const s = storage(); const e = createJournalEntry({ sourceId: 'BILL-1', sourceModule: 'purchase', type: 'BILL', date: '2026-12-29', description: 'Supplier bill', lines: [{ account: 'Inventory', debit: 100, credit: 0 }, { account: 'Accounts Payable', debit: 0, credit: 100 }] });
    expect(postJournalEntry(s, e).ok).toBe(true); expect(postJournalEntry(s, e).duplicate).toBe(true);
    const rev = reverseJournalEntry(e); expect(rev.lines[0].debit).toBe(0); expect(rev.lines[0].credit).toBe(100); expect(readJournal(s)).toHaveLength(1);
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
});
