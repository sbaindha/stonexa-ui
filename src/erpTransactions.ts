import { assignDocumentNumber, assignDocumentNumbers, journalSeries, inventorySeries } from "./documentNumbering";
/** Frontend-only transaction primitives. localStorage remains non-atomic across tabs;
 * these helpers provide validation, rollback-on-error and an append-only local journal. */
export type JournalLine = { account: string; debit: number; credit: number };
export type JournalEntry = {
  id: string; documentNo?: string; sourceId: string; sourceModule: string; type: string; date: string;
  description: string; lines: JournalLine[]; reverses?: string; createdAt: string;
};
export type InventoryMovement = {
  id: string; documentNo?: string; sourceId: string; itemId: string; movement: 'IN' | 'OUT' | 'ADJUST'; quantity: number;
  unit: string; from?: string; to?: string; reason: string; reverses?: string; createdAt: string;
};
const JOURNAL_KEY = 'stonexa-accounting-journal-v1';
const MOVEMENT_KEY = 'stonexa-inventory-movements-v1';
const TX_LOG_KEY = 'stonexa-transaction-log-v1';
const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const safeId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

function readArray<T>(storage: Storage, key: string): T[] {
  const raw = storage.getItem(key);
  if (raw === null) return [];
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error(`Invalid stored transaction data: ${key}`);
  return value as T[];
}

export function validateJournalLines(lines: JournalLine[]): { ok: boolean; difference: number; error?: string } {
  if (!Array.isArray(lines) || lines.length < 2) return { ok: false, difference: 0, error: 'A journal requires at least two account lines.' };
  let debit = 0; let credit = 0;
  for (const line of lines) {
    if (!line.account.trim() || !Number.isFinite(line.debit) || !Number.isFinite(line.credit) || line.debit < 0 || line.credit < 0 || (line.debit > 0 && line.credit > 0)) {
      return { ok: false, difference: 0, error: 'Each journal line needs an account and a non-negative debit or credit (not both).' };
    }
    debit += line.debit; credit += line.credit;
  }
  const difference = money(debit - credit);
  return difference === 0 && debit > 0 ? { ok: true, difference } : { ok: false, difference, error: 'Journal debits and credits must be equal and greater than zero.' };
}

export function createJournalEntry(input: Omit<JournalEntry, 'id' | 'createdAt'>, now = new Date().toISOString()): JournalEntry {
  const check = validateJournalLines(input.lines);
  if (!check.ok) throw new Error(check.error);
  return { ...input, id: safeId(), createdAt: now, lines: input.lines.map(line => ({ ...line, debit: money(line.debit), credit: money(line.credit) })) };
}

export function reverseJournalEntry(entry: JournalEntry, date = new Date().toISOString().slice(0, 10)): JournalEntry {
  return createJournalEntry({ sourceId: `${entry.sourceId}:REV:${entry.id}`, sourceModule: entry.sourceModule, type: 'REVERSAL', date,
    description: `Reversal of ${entry.id}: ${entry.description}`, reverses: entry.id,
    lines: entry.lines.map(line => ({ account: line.account, debit: line.credit, credit: line.debit })) });
}

/** Creates a linked journal reversal while allowing the voucher workflow to retain its own source ID. */
export function createLinkedReversalJournalEntry(original: JournalEntry, sourceId: string, description: string, date = new Date().toISOString().slice(0, 10)): JournalEntry {
  if (!sourceId.trim() || !description.trim()) throw new Error("A reversal requires a source reference and description.");
  return createJournalEntry({
    sourceId,
    sourceModule: original.sourceModule,
    type: "REVERSAL",
    date,
    description,
    reverses: original.id,
    lines: original.lines.map(line => ({ account: line.account, debit: line.credit, credit: line.debit })),
  });
}

/** Commits multiple localStorage values with best-effort rollback on quota/security errors. */
export function commitStorageTransaction(storage: Storage, changes: Record<string, string>, action: string, sourceId: string): void {
  const keys = Object.keys(changes);
  const before = new Map(keys.map(key => [key, storage.getItem(key)]));
  const logBefore = storage.getItem(TX_LOG_KEY);
  try {
    for (const [key, value] of Object.entries(changes)) {
      JSON.parse(value);
      storage.setItem(key, value);
    }
    const log = logBefore ? JSON.parse(logBefore) as unknown : [];
    if (!Array.isArray(log)) throw new Error('Transaction log is corrupted.');
    storage.setItem(TX_LOG_KEY, JSON.stringify([...log, { id: safeId(), action, sourceId, keys, at: new Date().toISOString(), status: 'committed' }]));
  } catch (error) {
    for (const [key, value] of before) {
      try { if (value === null) storage.removeItem(key); else storage.setItem(key, value); } catch { /* quota may prevent rollback */ }
    }
    try { if (logBefore === null) storage.removeItem(TX_LOG_KEY); else storage.setItem(TX_LOG_KEY, logBefore); } catch { /* best effort */ }
    throw error;
  }
}

/** Atomically posts several journal entries together with related module register/ledger changes. */
export function postJournalEntriesWithChanges(
  storage: Storage,
  entries: JournalEntry[],
  additionalChanges: Record<string, string>,
  action: string,
  sourceId: string,
): JournalEntry[] {
  const rows = readJournal(storage);
  const nextRows = [...rows];
  const numbered: JournalEntry[] = [];
  for (const entry of entries) {
    if (nextRows.some(row => row.id === entry.id || (row.sourceId === entry.sourceId && row.type === entry.type) || Boolean(entry.reverses && row.reverses === entry.reverses))) {
      throw new Error(`Duplicate journal posting for source ${entry.sourceId}.`);
    }
    const check = validateJournalLines(entry.lines);
    if (!check.ok) throw new Error(check.error);
    const next = assignDocumentNumber(storage, entry, journalSeries(entry.type, entry.description, entry.sourceId), nextRows);
    nextRows.push(next);
    numbered.push(next);
  }
  if (!numbered.length && !Object.keys(additionalChanges).length) return [];
  commitStorageTransaction(storage, { [JOURNAL_KEY]: JSON.stringify(nextRows), ...additionalChanges }, action, sourceId);
  return numbered;
}

export function postJournalEntry(storage: Storage, entry: JournalEntry): { ok: boolean; duplicate: boolean } {
  const rows = readJournal(storage);
  if (rows.some(row => row.id === entry.id || (row.sourceId === entry.sourceId && row.type === entry.type) || Boolean(entry.reverses && row.reverses === entry.reverses))) return { ok: false, duplicate: true };
  const check = validateJournalLines(entry.lines);
  if (!check.ok) throw new Error(check.error);
  const numbered = assignDocumentNumber(storage, entry, journalSeries(entry.type, entry.description, entry.sourceId), rows);
  commitStorageTransaction(storage, { [JOURNAL_KEY]: JSON.stringify([...rows, numbered]) }, 'journal.post', entry.sourceId);
  return { ok: true, duplicate: false };
}

export function createInventoryMovementEntry(movement: Omit<InventoryMovement, "id" | "createdAt">, now = new Date().toISOString()): InventoryMovement {
  if (!movement.itemId.trim() || !Number.isFinite(movement.quantity) || movement.quantity <= 0) throw new Error("Inventory movement requires an item and positive quantity.");
  return { ...movement, id: safeId(), createdAt: now };
}

export function reverseInventoryMovementEntry(movement: InventoryMovement, now = new Date().toISOString()): InventoryMovement {
  return {
    ...movement,
    id: safeId(),
    sourceId: movement.sourceId + ":REV:" + movement.id,
    movement: movement.movement === "IN" ? "OUT" : movement.movement === "OUT" ? "IN" : "ADJUST",
    quantity: movement.movement === "ADJUST" ? -movement.quantity : movement.quantity,
    from: movement.to,
    to: movement.from,
    reverses: movement.id,
    reason: "Reversal: " + movement.reason,
    createdAt: now,
  };
}

export function postInventoryMovement(storage: Storage, movement: Omit<InventoryMovement, 'id' | 'createdAt'>): InventoryMovement {
  const rows = readInventoryMovements(storage);
  if (rows.some(row => row.sourceId === movement.sourceId && row.itemId === movement.itemId && row.movement === movement.movement)) throw new Error('Duplicate inventory movement for this source and item.');
  const entry = assignDocumentNumber(storage, createInventoryMovementEntry(movement), inventorySeries(movement.movement), rows);
  commitStorageTransaction(storage, { [MOVEMENT_KEY]: JSON.stringify([...rows, entry]) }, 'inventory.move', movement.sourceId);
  return entry;
}

export function reverseInventoryMovement(storage: Storage, movement: InventoryMovement): InventoryMovement {
  const rows = readInventoryMovements(storage);
  if (rows.some(row => row.reverses === movement.id)) throw new Error('Inventory movement has already been reversed.');
  const inverse = assignDocumentNumber(storage, { ...movement, id: safeId(), sourceId: `${movement.sourceId}:REV:${movement.id}`,
    movement: movement.movement === 'IN' ? 'OUT' : movement.movement === 'OUT' ? 'IN' : 'ADJUST',
    quantity: movement.movement === 'ADJUST' ? -movement.quantity : movement.quantity,
    from: movement.to, to: movement.from, reverses: movement.id, reason: `Reversal: ${movement.reason}`, createdAt: new Date().toISOString() }, "SRV", rows);
  commitStorageTransaction(storage, { [MOVEMENT_KEY]: JSON.stringify([...rows, inverse]) }, 'inventory.reverse', movement.sourceId);
  return inverse;
}

export function readJournal(storage: Storage): JournalEntry[] {
  const rows = readArray<JournalEntry>(storage, JOURNAL_KEY);
  const numbered = assignDocumentNumbers(storage, rows, row => journalSeries(row.type, row.description, row.sourceId));
  if (numbered.some((row, index) => row.documentNo !== rows[index]?.documentNo)) { try { storage.setItem(JOURNAL_KEY, JSON.stringify(numbered)); } catch { /* keep in-memory read usable when storage is full */ } }
  return numbered;
}
export function readInventoryMovements(storage: Storage): InventoryMovement[] {
  const rows = readArray<InventoryMovement>(storage, MOVEMENT_KEY);
  const numbered = assignDocumentNumbers(storage, rows, row => inventorySeries(row.movement, row.reverses));
  if (numbered.some((row, index) => row.documentNo !== rows[index]?.documentNo)) { try { storage.setItem(MOVEMENT_KEY, JSON.stringify(numbered)); } catch { /* keep in-memory read usable when storage is full */ } }
  return numbered;
}
export function readTransactionLog(storage: Storage): Array<Record<string, unknown>> { return readArray(storage, TX_LOG_KEY); }

/** Maps the legacy voucher form to a balanced double-entry journal. */
export function journalEntryForVoucher(voucher: string[]): JournalEntry | null {
  const sourceId = (voucher[0] ?? '').trim(); const party = (voucher[1] ?? '').trim();
  const type = (voucher[2] ?? '').trim(); const amount = Number((voucher[3] ?? '').replace(/[^0-9.-]/g, ''));
  if (!sourceId || !party || !Number.isFinite(amount) || amount <= 0) return null;
  const lower = type.toLowerCase();
  const reversal = /reversal|reversed|void|cancelled/.test(lower);
  const receipt = /receipt|received from customer/.test(lower);
  const payment = /payment|paid|settlement/.test(lower);
  const expense = /expense|salary|payroll|utility|maintenance/.test(lower);
  const sale = /sales invoice|customer invoice|invoice raised/.test(lower);
  let debitAccount: string; let creditAccount: string;
  if (receipt) { debitAccount = 'Cash / Bank'; creditAccount = `Accounts Receivable - ${party}`; }
  else if (expense) { debitAccount = `Expense - ${party}`; creditAccount = 'Cash / Bank'; }
  else if (payment) { debitAccount = `Accounts Payable - ${party}`; creditAccount = 'Cash / Bank'; }
  else if (sale) { debitAccount = `Accounts Receivable - ${party}`; creditAccount = 'Sales Revenue'; }
  else { debitAccount = 'Inventory / Purchase'; creditAccount = `Accounts Payable - ${party}`; }
  const payroll = /salary|payroll/.test(lower);
  if (payroll) {
    const gross = Number(voucher[7]);
    const deductions = Number(voucher[8]);
    const netPay = Number.isFinite(gross) && Number.isFinite(deductions) ? money(gross - deductions) : 0;
    if (Number.isFinite(gross) && Number.isFinite(deductions) && gross > 0 && deductions >= 0 && netPay > 0 && Math.abs(netPay - amount) <= 0.01) {
      const lines: JournalLine[] = [
        { account: "Salary Expense", debit: reversal ? 0 : gross, credit: reversal ? gross : 0 },
        ...(deductions > 0 ? [{ account: "Salary Deductions Payable", debit: reversal ? deductions : 0, credit: reversal ? 0 : deductions }] : []),
        { account: "Cash / Bank", debit: reversal ? netPay : 0, credit: reversal ? 0 : netPay },
      ];
      const payrollCheck = validateJournalLines(lines);
      if (!payrollCheck.ok) throw new Error(`Payroll journal invalid: ${JSON.stringify({ gross, deductions, amount, netPay, reversal, lines, difference: payrollCheck.difference })}`);
      return createJournalEntry({ sourceId, sourceModule: "accounting", type: reversal ? "REVERSAL" : type, date: voucher[5] || new Date().toISOString().slice(0, 10), description: `${type}: ${party}`, lines });
    }
  }
  if (sale) {
    const taxable = Number(voucher[8]) > 0 ? Number(voucher[8]) : amount;
    const gst = Number(voucher[9]) > 0 ? Number(voucher[9]) : Math.max(0, amount - taxable);
    const lines: JournalLine[] = reversal
      ? [
          { account: `Accounts Receivable - ${party}`, debit: 0, credit: amount },
          { account: 'Sales Revenue', debit: taxable, credit: 0 },
          ...(gst > 0 ? [{ account: 'GST Payable', debit: gst, credit: 0 }] : []),
        ]
      : [
          { account: `Accounts Receivable - ${party}`, debit: amount, credit: 0 },
          { account: 'Sales Revenue', debit: 0, credit: taxable },
          ...(gst > 0 ? [{ account: 'GST Payable', debit: 0, credit: gst }] : []),
        ];
    return createJournalEntry({ sourceId, sourceModule: 'accounting', type: reversal ? 'REVERSAL' : type, date: voucher[5] || new Date().toISOString().slice(0, 10), description: `${type}: ${party}`, lines });
  }
  const lines: JournalLine[] = reversal
    ? [{ account: debitAccount, debit: 0, credit: amount }, { account: creditAccount, debit: amount, credit: 0 }]
    : [{ account: debitAccount, debit: amount, credit: 0 }, { account: creditAccount, debit: 0, credit: amount }];
  return createJournalEntry({ sourceId, sourceModule: 'accounting', type: reversal ? 'REVERSAL' : type, date: voucher[5] || new Date().toISOString().slice(0, 10), description: `${type}: ${party}`, lines });
}

/** Atomically commits a stock dispatch, its inventory movement, and the corresponding COGS journal entry. */
export function commitInventoryMovementAndJournalWithRows(
  storage: Storage,
  rowsKey: string,
  nextRows: string[][],
  movement: Omit<InventoryMovement, "id" | "createdAt">,
  journalEntry: JournalEntry,
  additionalChanges: Record<string, string> = {},
): { movement: InventoryMovement; journal: JournalEntry } {
  if (!movement.itemId.trim() || !Number.isFinite(movement.quantity) || movement.quantity <= 0) {
    throw new Error("Inventory movement requires an item and positive quantity.");
  }
  const movements = readInventoryMovements(storage);
  if (movements.some(row => row.sourceId === movement.sourceId && row.itemId === movement.itemId && row.movement === movement.movement)) {
    throw new Error("Duplicate inventory movement for this source and item.");
  }
  const journalRows = readJournal(storage);
  if (journalRows.some(row => row.id === journalEntry.id || (row.sourceId === journalEntry.sourceId && row.type === journalEntry.type) || Boolean(journalEntry.reverses && row.reverses === journalEntry.reverses))) {
    throw new Error("Duplicate dispatch journal posting.");
  }
  const check = validateJournalLines(journalEntry.lines);
  if (!check.ok) throw new Error(check.error);
  const numberedMovement = assignDocumentNumber(storage, { ...movement, id: safeId(), createdAt: new Date().toISOString() }, inventorySeries(movement.movement), movements);
  const numberedJournal = assignDocumentNumber(storage, journalEntry, journalSeries(journalEntry.type, journalEntry.description, journalEntry.sourceId), journalRows);
  commitStorageTransaction(storage, {
    [rowsKey]: JSON.stringify(nextRows),
    [MOVEMENT_KEY]: JSON.stringify([...movements, numberedMovement]),
    [JOURNAL_KEY]: JSON.stringify([...journalRows, numberedJournal]),
    ...additionalChanges,
  }, "inventory.dispatch.with-accounting", movement.sourceId);
  return { movement: numberedMovement, journal: numberedJournal };
}

/** Atomically appends multiple item-level inventory movements with related source records. */
export function commitInventoryMovementsWithChanges(
  storage: Storage,
  movements: Array<Omit<InventoryMovement, "id" | "createdAt">>,
  additionalChanges: Record<string, string>,
  action: string,
  sourceId: string,
): InventoryMovement[] {
  const existing = readInventoryMovements(storage);
  const next = [...existing];
  const created: InventoryMovement[] = [];
  for (const movement of movements) {
    if (!movement.itemId.trim() || !Number.isFinite(movement.quantity) || movement.quantity <= 0) throw new Error("Inventory movement requires an item and positive quantity.");
    if (next.some(row => row.sourceId === movement.sourceId && row.itemId === movement.itemId && row.movement === movement.movement)) throw new Error("Duplicate inventory movement for this source and item.");
    const entry = assignDocumentNumber(storage, { ...movement, id: safeId(), createdAt: new Date().toISOString() }, inventorySeries(movement.movement), next);
    next.push(entry); created.push(entry);
  }
  commitStorageTransaction(storage, { ...additionalChanges, [MOVEMENT_KEY]: JSON.stringify(next) }, action, sourceId);
  return created;
}

/** Atomically commits item-level stock movements, inventory rows, a balanced journal and related records. */
export function commitInventoryMovementsAndJournalWithRows(
  storage: Storage,
  rowsKey: string,
  nextRows: string[][],
  movements: Array<Omit<InventoryMovement, "id" | "createdAt">>,
  journalEntry: JournalEntry,
  additionalChanges: Record<string, string> = {},
): { movements: InventoryMovement[]; journal: JournalEntry } {
  const existing = readInventoryMovements(storage);
  const next = [...existing];
  const created: InventoryMovement[] = [];
  for (const movement of movements) {
    if (!movement.itemId.trim() || !Number.isFinite(movement.quantity) || movement.quantity <= 0) throw new Error("Inventory movement requires an item and positive quantity.");
    if (next.some(row => row.sourceId === movement.sourceId && row.itemId === movement.itemId && row.movement === movement.movement)) throw new Error("Duplicate inventory movement for this source and item.");
    const entry = assignDocumentNumber(storage, { ...movement, id: safeId(), createdAt: new Date().toISOString() }, inventorySeries(movement.movement), next);
    next.push(entry); created.push(entry);
  }
  const journalRows = readJournal(storage);
  if (journalRows.some(row => row.id === journalEntry.id || (row.sourceId === journalEntry.sourceId && row.type === journalEntry.type) || Boolean(journalEntry.reverses && row.reverses === journalEntry.reverses))) throw new Error("Duplicate inventory journal posting.");
  const check = validateJournalLines(journalEntry.lines);
  if (!check.ok) throw new Error(check.error);
  const numberedJournal = assignDocumentNumber(storage, journalEntry, journalSeries(journalEntry.type, journalEntry.description, journalEntry.sourceId), journalRows);
  commitStorageTransaction(storage, {
    [rowsKey]: JSON.stringify(nextRows),
    [MOVEMENT_KEY]: JSON.stringify(next),
    [JOURNAL_KEY]: JSON.stringify([...journalRows, numberedJournal]),
    ...additionalChanges,
  }, "inventory.multi-item-dispatch.with-accounting", journalEntry.sourceId);
  return { movements: created, journal: numberedJournal };
}
export function commitInventoryMovementWithRows(storage: Storage, rowsKey: string, nextRows: string[][], movement: Omit<InventoryMovement, 'id' | 'createdAt'>): InventoryMovement {
  if (!movement.itemId.trim() || !Number.isFinite(movement.quantity) || movement.quantity <= 0) throw new Error('Inventory movement requires an item and positive quantity.');
  const rows = readInventoryMovements(storage);
  if (rows.some(row => row.sourceId === movement.sourceId && row.itemId === movement.itemId && row.movement === movement.movement)) throw new Error('Duplicate inventory movement for this source and item.');
  const entry = assignDocumentNumber(storage, { ...movement, id: safeId(), createdAt: new Date().toISOString() }, inventorySeries(movement.movement), rows);
  commitStorageTransaction(storage, { [rowsKey]: JSON.stringify(nextRows), [MOVEMENT_KEY]: JSON.stringify([...rows, entry]) }, 'inventory.move.with-stock', movement.sourceId);
  return entry;
}
