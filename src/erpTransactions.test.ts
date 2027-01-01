import { describe, expect, it } from 'vitest';
import { verifyJournalBalance } from './purchaseReconciliation';
import { commitStorageTransaction, commitInventoryMovementWithRows, createJournalEntry, postJournalEntry, postInventoryMovement, readInventoryMovements, readJournal, reverseInventoryMovement, createInventoryMovementEntry, reverseInventoryMovementEntry, reverseJournalEntry, createLinkedReversalJournalEntry, postJournalEntriesWithChanges, commitInventoryMovementAndJournalWithRows, commitInventoryMovementsWithChanges, commitInventoryMovementsAndJournalWithRows, validateJournalLines, journalEntryForVoucher } from './erpTransactions';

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

  it('creates voucher-linked reversals that pass journal integrity verification', () => {
    const original = createJournalEntry({
      sourceId: 'JV-2026-0012', sourceModule: 'blockPurchase', type: 'SUPPLIER_BILL',
      date: '2026-12-29', description: 'Block purchase supplier bill',
      lines: [{ account: 'Inventory', debit: 100, credit: 0 }, { account: 'Accounts Payable - Supplier A', debit: 0, credit: 100 }],
    });
    const reversal = createLinkedReversalJournalEntry(original, 'RV-2026-0003', 'Reversal of supplier bill', '2026-12-30');
    expect(reversal).toMatchObject({ sourceId: 'RV-2026-0003', sourceModule: 'blockPurchase', type: 'REVERSAL', reverses: original.id });
    expect(reversal.lines).toEqual([{ account: 'Inventory', debit: 0, credit: 100 }, { account: 'Accounts Payable - Supplier A', debit: 100, credit: 0 }]);
    expect(verifyJournalBalance([original, reversal]).integrityIssues).toEqual([]);
  });
  it('rejects a second journal reversal of the same original entry, even with a different voucher reference', () => {
    const s = storage();
    const original = createJournalEntry({
      sourceId: 'BILL-ORIGINAL-1', sourceModule: 'purchase', type: 'SUPPLIER_BILL',
      date: '2026-12-29', description: 'Supplier bill',
      lines: [{ account: 'Inventory', debit: 500, credit: 0 }, { account: 'Accounts Payable', debit: 0, credit: 500 }],
    });
    expect(postJournalEntry(s, original)).toMatchObject({ ok: true, duplicate: false });
    const firstReversal = createLinkedReversalJournalEntry(original, 'RV-2026-0001', 'First reversal');
    expect(postJournalEntry(s, firstReversal)).toMatchObject({ ok: true, duplicate: false });
    const secondReversal = createLinkedReversalJournalEntry(original, 'RV-2026-0002', 'Second reversal');
    expect(postJournalEntry(s, secondReversal)).toMatchObject({ ok: false, duplicate: true });
    expect(readJournal(s)).toHaveLength(2);
  });

  it('rejects duplicate reversals in atomic multi-entry journal posting', () => {
    const s = storage();
    const original = createJournalEntry({
      sourceId: 'BILL-ORIGINAL-2', sourceModule: 'purchase', type: 'SUPPLIER_BILL',
      date: '2026-12-29', description: 'Supplier bill',
      lines: [{ account: 'Inventory', debit: 250, credit: 0 }, { account: 'Accounts Payable', debit: 0, credit: 250 }],
    });
    const first = createLinkedReversalJournalEntry(original, 'RV-2026-0011', 'First reversal');
    const second = createLinkedReversalJournalEntry(original, 'RV-2026-0012', 'Second reversal');
    expect(() => postJournalEntriesWithChanges(s, [original, first, second], {}, 'test.batch', original.sourceId)).toThrow(/duplicate journal posting/i);
    expect(readJournal(s)).toHaveLength(0);
  });

  it('atomically posts invoice and receipt journals with their module registers', () => {
    const s = storage();
    const invoice = createJournalEntry({
      sourceId: 'SI-0001', sourceModule: 'sales', type: 'Sales invoice INV-1', date: '2026-12-31',
      description: 'Sales invoice INV-1', lines: [{ account: 'Accounts Receivable - ABC', debit: 1000, credit: 0 }, { account: 'Sales Revenue', debit: 0, credit: 1000 }],
    });
    const receipt = createJournalEntry({
      sourceId: 'RC-0001', sourceModule: 'sales', type: 'Customer receipt for INV-1', date: '2026-12-31',
      description: 'Customer receipt for INV-1', lines: [{ account: 'Cash / Bank', debit: 1000, credit: 0 }, { account: 'Accounts Receivable - ABC', debit: 0, credit: 1000 }],
    });
    const posted = postJournalEntriesWithChanges(s, [invoice, receipt], {
      'stonexa-module-accounting-v1': JSON.stringify([['SI-0001'], ['RC-0001']]),
      'stonexa-module-ledger-v1': JSON.stringify([['31 Dec', 'ABC (Debtor)']]),
    }, 'sales.invoice.accounting.sync', 'INV-1');
    expect(posted).toHaveLength(2);
    expect(readJournal(s)).toHaveLength(2);
    expect(s.getItem('stonexa-module-accounting-v1')).toContain('SI-0001');
    expect(s.getItem('stonexa-module-ledger-v1')).toContain('ABC (Debtor)');
    expect(verifyJournalBalance(readJournal(s)).balanced).toBe(true);
  });
  it('atomically commits a sales dispatch with inventory OUT and COGS journal', () => {
    const s = storage();
    const journal = createJournalEntry({
      sourceId: 'SO-1:DISPATCH-COGS', sourceModule: 'sales', type: 'DISPATCH_COGS',
      date: '2026-12-31', description: 'Cost of goods sold on dispatch SO-1',
      lines: [{ account: 'Cost of Goods Sold', debit: 6120, credit: 0 }, { account: 'Inventory', debit: 0, credit: 6120 }],
    });
    const result = commitInventoryMovementAndJournalWithRows(
      s, 'stonexa-module-slabInventory-v1', [['SLB-1', 'Dispatched']],
      { sourceId: 'SO-1', itemId: 'SLB-1', movement: 'OUT', quantity: 55.08, unit: 'sqft', reason: 'Sales dispatch' },
      journal,
      { 'stonexa-module-dispatch-v1': JSON.stringify([['LR-1', 'ABC']]) },
    );
    expect(result.journal.type).toBe('DISPATCH_COGS');
    expect(readInventoryMovements(s)).toHaveLength(1);
    expect(readJournal(s)).toHaveLength(1);
    expect(s.getItem('stonexa-module-slabInventory-v1')).toContain('Dispatched');
    expect(s.getItem('stonexa-module-dispatch-v1')).toContain('LR-1');
    expect(verifyJournalBalance(readJournal(s)).balanced).toBe(true);
    expect(() => commitInventoryMovementAndJournalWithRows(
      s, 'stonexa-module-slabInventory-v1', [['SLB-1', 'Dispatched']],
      { sourceId: 'SO-1', itemId: 'SLB-1', movement: 'OUT', quantity: 55.08, unit: 'sqft', reason: 'Sales dispatch' },
      journal,
    )).toThrow(/duplicate inventory movement/i);
  });
  it('atomically posts multiple item-level movements with source records', () => {
    const s = storage();
    const movements = commitInventoryMovementsWithChanges(s, [
      { sourceId: 'PUR-10', itemId: 'BLK-10', movement: 'IN', quantity: 8.2, unit: 'TON', from: 'Supplier', to: 'Yard A', reason: 'Purchase inward' },
      { sourceId: 'PUR-10', itemId: 'BLK-11', movement: 'IN', quantity: 7.6, unit: 'TON', from: 'Supplier', to: 'Yard A', reason: 'Purchase inward' },
    ], { 'stonexa-module-blockYard-v1': JSON.stringify([['BLK-10'], ['BLK-11']]) }, 'purchase.inward', 'PUR-10');
    expect(movements).toHaveLength(2);
    expect(readInventoryMovements(s).map(row => row.itemId)).toEqual(['BLK-10', 'BLK-11']);
    expect(s.getItem('stonexa-module-blockYard-v1')).toContain('BLK-11');
  });

  it('commits per-slab dispatch movements with inventory and one balanced COGS journal', () => {
    const s = storage();
    const journal = createJournalEntry({ sourceId: 'SO-ITEMS:DISPATCH-COGS', sourceModule: 'sales', type: 'DISPATCH_COGS', date: '2027-01-01', description: 'Slab dispatch', lines: [{ account: 'Cost of Goods Sold', debit: 12000, credit: 0 }, { account: 'Inventory', debit: 0, credit: 12000 }] });
    const result = commitInventoryMovementsAndJournalWithRows(s, 'stonexa-module-slabInventory-v1', [['SLB-10', 'Dispatched'], ['SLB-11', 'Dispatched']], [
      { sourceId: 'SO-ITEMS', itemId: 'SLB-10', movement: 'OUT', quantity: 1, unit: 'slab', from: 'Rack A1', to: 'Customer A', reason: 'Sales dispatch SO-ITEMS' },
      { sourceId: 'SO-ITEMS', itemId: 'SLB-11', movement: 'OUT', quantity: 1, unit: 'slab', from: 'Rack A2', to: 'Customer A', reason: 'Sales dispatch SO-ITEMS' },
    ], journal);
    expect(result.movements).toHaveLength(2);
    expect(readInventoryMovements(s).map(row => row.itemId)).toEqual(['SLB-10', 'SLB-11']);
    expect(readJournal(s)).toHaveLength(1);
    expect(verifyJournalBalance(readJournal(s)).balanced).toBe(true);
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
  it('rolls back earlier keys when a later write fails', () => {
    const s = storage(); s.setItem('a', '1'); let writes = 0;
    const broken = { ...s, get length() { return s.length; }, key: (i: number) => s.key(i), getItem: (k: string) => s.getItem(k), removeItem: (k: string) => s.removeItem(k), setItem: (k: string, v: string) => { writes += 1; if (writes === 2) throw new Error('quota'); s.setItem(k, v); } } as Storage;
    expect(() => commitStorageTransaction(broken, { a: '2', b: '3' }, 'test', 'T-1')).toThrow(); expect(s.getItem('a')).toBe('1');
  });
});
