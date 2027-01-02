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
export type StockTransferSnapshot = { transferId: string; itemId: string; from: string; to: string; date: string; user: string };
export type StockAdjustmentSnapshot = { adjustmentId: string; itemId: string; reason: string; quantityChange: number; unit: "pc"; date: string };
const JOURNAL_KEY = 'stonexa-accounting-journal-v1';
const MOVEMENT_KEY = 'stonexa-inventory-movements-v1';
const TX_LOG_KEY = 'stonexa-transaction-log-v1';
const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const safeId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

/**
 * Returns whether a ledger entry currently has an active reversal.
 * Reversal-of-reversal chains toggle the original entry back to active.
 * A corrupt cycle is rejected instead of being treated as a valid state.
 */
export function isEffectivelyReversed<T extends { id: string; reverses?: string }>(rows: T[], entryId: string): boolean {
  const children = new Map<string, string[]>();
  for (const row of rows) {
    if (typeof row?.reverses !== "string") continue;
    const direct = children.get(row.reverses) ?? [];
    direct.push(row.id);
    children.set(row.reverses, direct);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const effective = new Map<string, boolean>();
  const stack: Array<{ id: string; exit: boolean }> = [{ id: entryId, exit: false }];
  while (stack.length) {
    const current = stack.pop()!;
    if (current.exit) {
      const direct = children.get(current.id) ?? [];
      effective.set(current.id, direct.some(id => !effective.get(id)));
      visiting.delete(current.id);
      visited.add(current.id);
      continue;
    }
    if (visiting.has(current.id)) throw new Error("A ledger reversal chain contains a cycle.");
    if (visited.has(current.id)) continue;
    visiting.add(current.id);
    stack.push({ id: current.id, exit: true });
    const direct = children.get(current.id) ?? [];
    for (let index = direct.length - 1; index >= 0; index--) {
      const childId = direct[index];
      if (visiting.has(childId)) throw new Error("A ledger reversal chain contains a cycle.");
      if (!visited.has(childId)) stack.push({ id: childId, exit: false });
    }
  }
  return effective.get(entryId) ?? false;
}

function readArray<T>(storage: Storage, key: string): T[] {
  const raw = storage.getItem(key);
  if (raw === null) return [];
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error(`Invalid stored transaction data: ${key}`);
  return value as T[];
}

/** Fail closed when the append-only inventory ledger has ambiguous row identities. */
function assertInventoryMovementLedgerIntegrity(rows: InventoryMovement[]): void {
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== "object" || typeof row.id !== "string" || !row.id.trim()
      || typeof row.sourceId !== "string" || !row.sourceId.trim()
      || typeof row.itemId !== "string" || !row.itemId.trim()
      || !["IN", "OUT", "ADJUST"].includes(row.movement)
      || typeof row.quantity !== "number" || !Number.isFinite(row.quantity) || row.quantity === 0
      || typeof row.unit !== "string" || !row.unit.trim()
      || typeof row.reason !== "string" || !row.reason.trim()) {
      throw new Error("Inventory movement ledger contains a missing or invalid movement identity or record.");
    }
    if (ids.has(row.id)) throw new Error("Inventory movement ledger contains duplicate movement IDs.");
    ids.add(row.id);
  }
}

export function validateJournalLines(lines: JournalLine[]): { ok: boolean; difference: number; error?: string } {
  if (!Array.isArray(lines) || lines.length < 2) return { ok: false, difference: 0, error: 'A journal requires at least two account lines.' };
  let debit = 0; let credit = 0;
  for (const line of lines as unknown[]) {
    if (!line || typeof line !== "object") {
      return { ok: false, difference: 0, error: 'Each journal line must be a valid account line.' };
    }
    const row = line as Partial<JournalLine>;
    if (typeof row.account !== "string" || !row.account.trim()
      || typeof row.debit !== "number" || !Number.isFinite(row.debit)
      || typeof row.credit !== "number" || !Number.isFinite(row.credit)
      || row.debit < 0 || row.credit < 0 || (row.debit > 0 && row.credit > 0)) {
      return { ok: false, difference: 0, error: 'Each journal line needs an account and a non-negative debit or credit (not both).' };
    }
    debit += row.debit; credit += row.credit;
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

/** Fail closed when stored journal rows have ambiguous identities or reversal references. */
function assertJournalLedgerIntegrity(rows: JournalEntry[]): void {
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== "object" || typeof row.id !== "string" || !row.id.trim()
      || typeof row.sourceId !== "string" || !row.sourceId.trim()
      || typeof row.type !== "string" || !row.type.trim()
      || !validateJournalLines(row.lines).ok) {
      throw new Error("Journal ledger contains a missing or invalid journal identity or record.");
    }
    if (ids.has(row.id)) throw new Error("Journal ledger contains duplicate journal IDs.");
    ids.add(row.id);
  }
  // Each entry points to at most one original entry. Iteratively follow
  // parent links so validation remains linear and cannot overflow the call stack.
  const parentById = new Map<string, string>();
  for (const row of rows) {
    if (row.reverses !== undefined) {
      if (typeof row.reverses !== "string" || !row.reverses.trim() || row.reverses === row.id
        || !ids.has(row.reverses)) {
        throw new Error("Journal ledger contains an invalid or ambiguous reversal reference.");
      }
      parentById.set(row.id, row.reverses);
    }
  }
  const state = new Map<string, 0 | 1 | 2>();
  for (const startId of ids) {
    if (state.get(startId) === 2) continue;
    const path: string[] = [];
    let currentId: string | undefined = startId;
    while (currentId !== undefined && state.get(currentId) !== 2) {
      if (state.get(currentId) === 1) throw new Error("Journal ledger contains a cyclic reversal chain.");
      state.set(currentId, 1);
      path.push(currentId);
      currentId = parentById.get(currentId);
    }
    for (const id of path) state.set(id, 2);
  }
}

export function commitJournalEntryWithChanges(
  storage: Storage,
  changes: Record<string, string>,
  entry: JournalEntry,
): { ok: boolean; duplicate: boolean } {
  if (Object.prototype.hasOwnProperty.call(changes, JOURNAL_KEY)) throw new Error("Journal rows must be committed through the journal entry argument.");
  const rows = readArray<JournalEntry>(storage, JOURNAL_KEY);
  assertJournalLedgerIntegrity(rows);
  if (rows.some(row => row.id === entry.id || (row.sourceId === entry.sourceId && row.type === entry.type))) return { ok: false, duplicate: true };
  const check = validateJournalLines(entry.lines);
  if (!check.ok) throw new Error(check.error);
  commitStorageTransaction(storage, {
    ...changes,
    [JOURNAL_KEY]: JSON.stringify([...rows, entry]),
  }, Object.keys(changes).length ? "journal.post.with-records" : "journal.post", entry.sourceId);
  return { ok: true, duplicate: false };
}

export function postJournalEntry(storage: Storage, entry: JournalEntry): { ok: boolean; duplicate: boolean } {
  return commitJournalEntryWithChanges(storage, {}, entry);
}

export function createInventoryMovementEntry(movement: Omit<InventoryMovement, "id" | "createdAt">, now = new Date().toISOString()): InventoryMovement {
  if (![movement.sourceId, movement.itemId, movement.reason, movement.unit].every(value => typeof value === "string" && value.trim())) {
    throw new Error("Inventory movement requires a source ID, item ID, unit and reason.");
  }
  if (!["IN", "OUT", "ADJUST"].includes(movement.movement) || !Number.isFinite(movement.quantity) || movement.quantity === 0 || (movement.movement !== "ADJUST" && movement.quantity < 0)) {
    throw new Error("IN/OUT movements require a positive quantity; ADJUST requires a non-zero signed quantity.");
  }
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

/**
 * Atomically commits related business rows and a batch of inventory movements.
 * A duplicate source/item/movement key aborts the whole batch instead of leaving
 * the business record and stock ledger out of sync.
 */
export function commitInventoryMovementsWithChanges(
  storage: Storage,
  changes: Record<string, string>,
  movements: Array<Omit<InventoryMovement, "id" | "createdAt">>,
): InventoryMovement[] {
  const changeKeys = Object.keys(changes);
  if (!changeKeys.length || changeKeys.includes(MOVEMENT_KEY) || !Array.isArray(movements) || movements.length === 0) {
    throw new Error("Inventory batch requires related changes and at least one movement.");
  }
  const rows = readArray<InventoryMovement>(storage, MOVEMENT_KEY);
  assertInventoryMovementLedgerIntegrity(rows);
  const seen = new Set<string>();
  const entries = movements.map(movement => {
    const key = `${movement.sourceId}\u0000${movement.itemId}\u0000${movement.movement}`;
    if (rows.some(row => row.sourceId === movement.sourceId && row.itemId === movement.itemId && row.movement === movement.movement) || seen.has(key)) {
      throw new Error("Duplicate inventory movement for this source and item.");
    }
    seen.add(key);
    return createInventoryMovementEntry(movement);
  });
  commitStorageTransaction(storage, {
    ...changes,
    [MOVEMENT_KEY]: JSON.stringify([...rows, ...entries]),
  }, "inventory.move.batch", entries.map(entry => entry.sourceId).join(","));
  return entries;
}

export function decideStockTransfer(
  storage: Storage,
  snapshot: StockTransferSnapshot,
  approvals: Array<{ id: string; type: string; entity: string; status: string }>,
  decision: "Approved" | "Rejected",
): void {
  const { transferId, itemId, from, to, date, user } = snapshot;
  if (![transferId, itemId, from, to, date, user].every(value => typeof value === "string" && value.trim()) || from.trim() === to.trim()) {
    throw new Error("Stock transfer details are incomplete or source and destination are identical.");
  }
  const transferKey = "stonexa-module-stockTransfer-v1";
  const approvalKey = "stonexa-approvals-v1";
  const transferRows = readArray<string[]>(storage, transferKey);
  const matchingTransfers = transferRows.reduce<number[]>((matches, row, index) => {
    if (Array.isArray(row) && row[0] === transferId) matches.push(index);
    return matches;
  }, []);
  if (matchingTransfers.length !== 1) {
    throw new Error("Stock transfer ID must identify exactly one transfer row.");
  }
  const transferIndex = matchingTransfers[0];
  const transfer = transferRows[transferIndex];
  if (!Array.isArray(transfer) || transfer[1] !== itemId || transfer[2] !== from || transfer[3] !== to || transfer[4] !== date || transfer[5] !== user || transfer[6] !== "Pending") {
    throw new Error("Pending stock transfer row does not match its approval snapshot.");
  }
  if (!Array.isArray(approvals) || approvals.some(row => !row || typeof row.id !== "string" || !row.id.trim())) {
    throw new Error("Stock transfer approvals contain a missing or invalid approval ID.");
  }
  const approvalIds = new Set<string>();
  for (const row of approvals) {
    if (approvalIds.has(row.id)) throw new Error("Stock transfer approvals contain duplicate approval IDs.");
    approvalIds.add(row.id);
  }
  const matchingApprovals = approvals.filter(row => row.type === "Stock transfer" && row.entity === transferId && row.status === "Pending");
  if (matchingApprovals.length !== 1) {
    throw new Error("Stock transfer must have exactly one pending approval.");
  }
  const approval = matchingApprovals[0];
  const nextApprovals = approvals.map(row => row.id === approval.id ? { ...row, status: decision } : row);
  const nextTransferRows = transferRows.map((row, index) => index === transferIndex
    ? [...row.slice(0, 6), decision, decision === "Approved" ? "Approved by Owner" : "Rejected by Owner", ...row.slice(8)]
    : row);
  const changes: Record<string, string> = {
    [transferKey]: JSON.stringify(nextTransferRows),
    [approvalKey]: JSON.stringify(nextApprovals),
  };
  if (decision === "Rejected") {
    commitStorageTransaction(storage, changes, "stock.transfer.reject", transferId);
    return;
  }
  const isSlab = itemId.startsWith("SLB-");
  const isBlock = itemId.startsWith("BLK-");
  if (!isSlab && !isBlock) throw new Error("Only existing slab or block IDs can be transferred.");
  const inventoryKey = isSlab ? "stonexa-module-slabInventory-v1" : "stonexa-module-blockYard-v1";
  const inventoryRows = readArray<string[]>(storage, inventoryKey);
  const matchingItems = inventoryRows.reduce<number[]>((matches, row, index) => {
    if (Array.isArray(row) && row[0] === itemId) matches.push(index);
    return matches;
  }, []);
  if (matchingItems.length !== 1) {
    throw new Error("Stock transfer item ID must identify exactly one inventory row.");
  }
  const itemIndex = matchingItems[0];
  const item = inventoryRows[itemIndex];
  const itemStatus = (isSlab ? item[5] : item[3]) ?? "";
  if (["Dispatched", "Sold", "Rejected", "Returned"].includes(itemStatus)) throw new Error(`Item ${itemId} is in a terminal stock state and cannot be transferred.`);
  const currentLocation = isSlab ? (item[10] ?? "").trim() : (item[4] ?? "").trim();
  const requestedFrom = from.trim();
  const sourceMatches = currentLocation === requestedFrom || currentLocation.startsWith(`${requestedFrom} ·`) || currentLocation.startsWith(`${requestedFrom} `);
  if (!sourceMatches) throw new Error(`Transfer source location mismatch. Current location: ${currentLocation || "blank"}.`);
  const nextInventoryRows = inventoryRows.map((row, index) => {
    if (index !== itemIndex) return row;
    const nextRow = [...row];
    if (isSlab) {
      const finish = (row[2] ?? "").split("·")[0].trim();
      nextRow[2] = finish ? `${finish} · ${to.trim()}` : to.trim();
      nextRow[10] = to.trim();
    } else {
      nextRow[4] = to.trim();
    }
    return nextRow;
  });
  changes[inventoryKey] = JSON.stringify(nextInventoryRows);
  commitInventoryMovementsWithChanges(storage, changes, [
    { sourceId: transferId, itemId, movement: "OUT", quantity: 1, unit: "pc", from: from.trim(), to: "In Transit", reason: `Stock transfer ${transferId} to ${to.trim()}` },
    { sourceId: transferId, itemId, movement: "IN", quantity: 1, unit: "pc", from: "In Transit", to: to.trim(), reason: `Stock transfer ${transferId} from ${from.trim()}` },
  ]);
}

export function postInventoryMovement(storage: Storage, movement: Omit<InventoryMovement, 'id' | 'createdAt'>): InventoryMovement {
  const rows = readArray<InventoryMovement>(storage, MOVEMENT_KEY);
  assertInventoryMovementLedgerIntegrity(rows);
  if (rows.some(row => row.sourceId === movement.sourceId && row.itemId === movement.itemId && row.movement === movement.movement)) throw new Error('Duplicate inventory movement for this source and item.');
  const entry = createInventoryMovementEntry(movement);
  commitStorageTransaction(storage, { [MOVEMENT_KEY]: JSON.stringify([...rows, entry]) }, 'inventory.move', movement.sourceId);
  return entry;
}

export function reverseInventoryMovement(storage: Storage, movement: InventoryMovement): InventoryMovement {
  const rows = readArray<InventoryMovement>(storage, MOVEMENT_KEY);
  assertInventoryMovementLedgerIntegrity(rows);
  const matches = rows.filter(row => row.id === movement.id);
  if (matches.length === 0) throw new Error("Inventory movement to reverse was not found in the stored ledger.");
  if (matches.length !== 1) throw new Error("Inventory movement to reverse must identify exactly one stored ledger row.");
  const original = matches[0];
  if (isEffectivelyReversed(rows, original.id)) throw new Error("Inventory movement has already been reversed.");
  const inverse = reverseInventoryMovementEntry(original);
  commitStorageTransaction(storage, { [MOVEMENT_KEY]: JSON.stringify([...rows, inverse]) }, "inventory.reverse", original.sourceId);
  return inverse;
}

export function readJournal(storage: Storage): JournalEntry[] { return readArray<JournalEntry>(storage, JOURNAL_KEY); }
export function readInventoryMovements(storage: Storage): InventoryMovement[] { return readArray<InventoryMovement>(storage, MOVEMENT_KEY); }
export function readTransactionLog(storage: Storage): Array<Record<string, unknown>> { return readArray(storage, TX_LOG_KEY); }

/** Maps the legacy voucher form to a balanced double-entry journal. */
export function journalEntryForVoucher(voucher: string[]): JournalEntry | null {
  const sourceId = (voucher[0] ?? '').trim(); const party = (voucher[1] ?? '').trim();
  const type = (voucher[2] ?? '').trim(); const amount = Number((voucher[3] ?? '').replace(/[^0-9.-]/g, ''));
  if (!sourceId || !party || !Number.isFinite(amount) || amount <= 0) return null;
  const lower = type.toLowerCase();
  const reversal = /reversal|reversed|void|cancelled/.test(lower);
  const receipt = /receipt|received from customer/.test(lower);
  const advancePayment = /advance payment/.test(lower);
  const payment = /payment|paid|settlement/.test(lower);
  const expense = /expense|salary|payroll|utility|maintenance/.test(lower);
  const sale = /sales invoice|customer invoice|invoice raised/.test(lower);
  let debitAccount: string; let creditAccount: string;
  if (receipt) { debitAccount = 'Cash / Bank'; creditAccount = `Accounts Receivable - ${party}`; }
  else if (advancePayment) { debitAccount = `Supplier Advances - ${party}`; creditAccount = 'Cash / Bank'; }
  else if (expense) { debitAccount = `Expense - ${party}`; creditAccount = 'Cash / Bank'; }
  else if (payment) { debitAccount = `Accounts Payable - ${party}`; creditAccount = 'Cash / Bank'; }
  else if (sale) { debitAccount = `Accounts Receivable - ${party}`; creditAccount = 'Sales Revenue'; }
  else { debitAccount = 'Inventory / Purchase'; creditAccount = `Accounts Payable - ${party}`; }
  const lines: JournalLine[] = reversal
    ? [{ account: debitAccount, debit: 0, credit: amount }, { account: creditAccount, debit: amount, credit: 0 }]
    : [{ account: debitAccount, debit: amount, credit: 0 }, { account: creditAccount, debit: 0, credit: amount }];
  return createJournalEntry({ sourceId, sourceModule: 'accounting', type: reversal ? 'REVERSAL' : type, date: voucher[5] || new Date().toISOString().slice(0, 10), description: `${type}: ${party}`, lines });
}

export function commitInventoryMovementWithRows(storage: Storage, rowsKey: string, nextRows: string[][], movement: Omit<InventoryMovement, 'id' | 'createdAt'>): InventoryMovement {
  if (!movement.itemId.trim() || !Number.isFinite(movement.quantity) || movement.quantity <= 0) throw new Error('Inventory movement requires an item and positive quantity.');
  const rows = readArray<InventoryMovement>(storage, MOVEMENT_KEY);
  assertInventoryMovementLedgerIntegrity(rows);
  if (rows.some(row => row.sourceId === movement.sourceId && row.itemId === movement.itemId && row.movement === movement.movement)) throw new Error('Duplicate inventory movement for this source and item.');
  const entry: InventoryMovement = { ...movement, id: safeId(), createdAt: new Date().toISOString() };
  commitStorageTransaction(storage, { [rowsKey]: JSON.stringify(nextRows), [MOVEMENT_KEY]: JSON.stringify([...rows, entry]) }, 'inventory.move.with-stock', movement.sourceId);
  return entry;
}


/**
 * Find a unique, signed bank-statement match against an actual bank-account
 * journal line. Positive statement credits match book debits; negative
 * statement debits match book credits. A journal entry can be matched once.
 */
export function findBankStatementMatch(
  journal: JournalEntry[],
  statementAmount: number,
  alreadyMatchedJournalIds: string[] = [],
): string | null {
  if (!Number.isFinite(statementAmount) || statementAmount === 0) return null;
  const used = new Set(alreadyMatchedJournalIds);
  const candidates = new Set<string>();
  for (const entry of journal) {
    if (used.has(entry.id)) continue;
    if (entry.lines.some(line =>
      /bank/i.test(line.account) && Math.abs((line.debit - line.credit) - statementAmount) < 0.01
    )) candidates.add(entry.id);
  }
  return candidates.size === 1 ? [...candidates][0] : null;
}

export function decideStockAdjustment(
  storage: Storage,
  snapshot: StockAdjustmentSnapshot,
  approvals: Array<{ id: string; type: string; entity: string; status: string }>,
  decision: "Approved" | "Rejected",
): void {
  const { adjustmentId, itemId, reason, quantityChange, unit, date } = snapshot;
  if (![adjustmentId, itemId, reason, date].every(value => typeof value === "string" && value.trim()) || unit !== "pc" || !Number.isFinite(quantityChange) || Math.abs(quantityChange) !== 1) {
    throw new Error("Stock adjustment requires one existing slab/block and a signed quantity of exactly 1 pc.");
  }
  const adjustmentKey = "stonexa-module-stockAdjustment-v1";
  const approvalKey = "stonexa-approvals-v1";
  const adjustmentRows = readArray<string[]>(storage, adjustmentKey);
  const matchingAdjustments = adjustmentRows.reduce<number[]>((matches, row, index) => {
    if (Array.isArray(row) && row[0] === adjustmentId) matches.push(index);
    return matches;
  }, []);
  if (matchingAdjustments.length !== 1) {
    throw new Error("Stock adjustment ID must identify exactly one adjustment row.");
  }
  const adjustmentIndex = matchingAdjustments[0];
  const adjustment = adjustmentRows[adjustmentIndex];
  const parsedQuantity = adjustment ? Number((adjustment[4] ?? "").trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(?:pc|pcs|piece|pieces)?$/i)?.[1]) : NaN;
  if (!adjustment || adjustment[1] !== date || adjustment[2] !== itemId || adjustment[3] !== reason || adjustment[5] !== "Pending" || !Number.isFinite(parsedQuantity) || parsedQuantity !== quantityChange) {
    throw new Error("Pending stock adjustment row does not match its approval snapshot.");
  }
  if (!Array.isArray(approvals) || approvals.some(row => !row || typeof row.id !== "string" || !row.id.trim())) {
    throw new Error("Stock adjustment approvals contain a missing or invalid approval ID.");
  }
  const approvalIds = new Set<string>();
  for (const row of approvals) {
    if (approvalIds.has(row.id)) throw new Error("Stock adjustment approvals contain duplicate approval IDs.");
    approvalIds.add(row.id);
  }
  const matchingApprovals = approvals.filter(row => row.type === "Stock adjustment" && row.entity === adjustmentId && row.status === "Pending");
  if (matchingApprovals.length !== 1) throw new Error("Stock adjustment must have exactly one pending approval.");
  const approval = matchingApprovals[0];
  const nextApprovals = approvals.map(row => row.id === approval.id ? { ...row, status: decision } : row);
  const nextAdjustmentRows = adjustmentRows.map((row, index) => index === adjustmentIndex
    ? [...row.slice(0, 5), decision, ...row.slice(6)]
    : row);
  const changes: Record<string, string> = {
    [adjustmentKey]: JSON.stringify(nextAdjustmentRows),
    [approvalKey]: JSON.stringify(nextApprovals),
  };
  if (decision === "Rejected") {
    commitStorageTransaction(storage, changes, "stock.adjustment.reject", adjustmentId);
    return;
  }
  const isSlab = itemId.startsWith("SLB-");
  const isBlock = itemId.startsWith("BLK-");
  if (!isSlab && !isBlock) throw new Error("Only existing slab or block IDs can be adjusted.");
  const inventoryKey = isSlab ? "stonexa-module-slabInventory-v1" : "stonexa-module-blockYard-v1";
  const inventoryRows = readArray<string[]>(storage, inventoryKey);
  const matchingItems = inventoryRows.reduce<number[]>((matches, row, index) => {
    if (Array.isArray(row) && row[0] === itemId) matches.push(index);
    return matches;
  }, []);
  if (matchingItems.length !== 1) {
    throw new Error("Stock adjustment item ID must identify exactly one inventory row.");
  }
  const itemIndex = matchingItems[0];
  const item = inventoryRows[itemIndex];
  const statusIndex = isSlab ? 5 : 3;
  const currentStatus = item[statusIndex] ?? "";
  const nextStatus = quantityChange < 0 ? "Adjusted Out" : "Available";
  if (quantityChange < 0 && currentStatus !== "Available") throw new Error("Only Available inventory can be adjusted out.");
  if (quantityChange > 0 && currentStatus !== "Adjusted Out") throw new Error("A positive adjustment can only restore an item previously marked Adjusted Out.");
  const nextInventoryRows = inventoryRows.map((row, index) => index === itemIndex
    ? row.map((cell, column) => column === statusIndex ? nextStatus : cell)
    : row);
  changes[inventoryKey] = JSON.stringify(nextInventoryRows);
  commitInventoryMovementsWithChanges(storage, changes, [{
    sourceId: adjustmentId,
    itemId,
    movement: "ADJUST",
    quantity: quantityChange,
    unit: "pc",
    from: currentStatus,
    to: nextStatus,
    reason: reason.trim(),
  }]);
}
