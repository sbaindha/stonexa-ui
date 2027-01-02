import { assignDocumentNumber } from "./documentNumbering";
import {
  commitStorageTransaction,
  createJournalEntry,
  createInventoryMovementEntry,
  readInventoryMovements,
  readJournal,
  reverseInventoryMovementEntry,
  reverseJournalEntry,
  isEffectivelyReversed,
  type InventoryMovement,
  type JournalEntry,
} from "./erpTransactions";

export type GeneralPurchasePosting = {
  id: string;
  documentNo?: string;
  date: string;
  supplier: string;
  billNo: string;
  category: string;
  item: string;
  quantity: number;
  unit: string;
  rate: number;
  gstAmount: number;
  total: number;
};

export const GENERAL_PURCHASE_POSTINGS_KEY = "stonexa-general-purchase-postings-v1";
const JOURNAL_KEY = "stonexa-accounting-journal-v1";
const MOVEMENT_KEY = "stonexa-inventory-movements-v1";
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const todayLocal = () => { const date = new Date(); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 10); };
const validDate = (value: string) => {
  if (value.length !== 10 || value[4] !== "-" || value[7] !== "-") return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const normalizeSupplier = (value: string) => value.trim().toLocaleLowerCase().replace(/\s+/g, " ");

export function generalPurchaseIsStockItem(purchase: Pick<GeneralPurchasePosting, "category" | "unit">): boolean {
  return purchase.category.trim().toLowerCase() !== "services" && purchase.unit.trim().toLowerCase() !== "service";
}

export function createGeneralPurchaseJournal(purchase: GeneralPurchasePosting): JournalEntry {
  const taxable = round2(purchase.quantity * purchase.rate);
  const gst = round2(purchase.gstAmount);
  const total = round2(purchase.total);
  if (!purchase.id.trim() || !purchase.supplier.trim() || !purchase.item.trim() ||
      !validDate(purchase.date) || purchase.date > todayLocal() ||
      !Number.isFinite(purchase.quantity) || purchase.quantity <= 0 ||
      !Number.isFinite(purchase.rate) || purchase.rate < 0 ||
      !Number.isFinite(taxable) || taxable < 0 || !Number.isFinite(gst) || gst < 0 ||
      !Number.isFinite(total) || total <= 0 || Math.abs(round2(taxable + gst - total)) > 0.01) {
    throw new Error("Invalid General Purchase totals; accounting entry was not created.");
  }
  const debitAccount = generalPurchaseIsStockItem(purchase) ? "Inventory" : "Factory Expenses";
  const lines = [
    { account: debitAccount, debit: taxable, credit: 0 },
    ...(gst > 0 ? [{ account: "Input GST (ITC pending review)", debit: gst, credit: 0 }] : []),
    { account: `Accounts Payable - ${purchase.supplier.trim()}`, debit: 0, credit: total },
  ];
  return createJournalEntry({
    sourceId: `GENERAL-PURCHASE:${purchase.id}`,
    sourceModule: "general-purchase",
    type: "PURCHASE",
    date: purchase.date,
    description: `General purchase ${purchase.billNo || purchase.id}: ${purchase.item.trim()}`,
    lines,
  });
}

/** Posts the bill once. Stock is intentionally not increased here; physical receipt is a separate action. */
export function postGeneralPurchaseAccounting(storage: Storage, purchase: GeneralPurchasePosting, additionalChanges: Record<string, string> = {}): JournalEntry {
  const journal = readJournal(storage);
  const sourceId = `GENERAL-PURCHASE:${purchase.id}`;
  const activePurchasePosting = journal.some(row => row.sourceId === sourceId && row.type === "PURCHASE" && !isEffectivelyReversed(journal, row.id));
  if (activePurchasePosting) throw new Error("This General Purchase is already posted to accounting.");
  const entry = assignDocumentNumber(storage, createGeneralPurchaseJournal(purchase), "JV", journal);
  commitStorageTransaction(storage, { [JOURNAL_KEY]: JSON.stringify([...journal, entry]), ...additionalChanges }, "general-purchase.accounting.post", purchase.id);
  return entry;
}

/** Records one receipt batch. Multiple inward entries are allowed up to the bill quantity. */
export function receiveGeneralPurchaseStock(storage: Storage, purchase: GeneralPurchasePosting, receivedQuantity = purchase.quantity): InventoryMovement | null {
  if (!generalPurchaseIsStockItem(purchase)) return null;
  if (!Number.isFinite(receivedQuantity) || receivedQuantity <= 0) {
    throw new Error("Received quantity must be greater than zero.");
  }
  const rows = readInventoryMovements(storage);
  const prefix = `GENERAL-PURCHASE-INWARD:${purchase.id}`;
  const activeInwards = rows.filter(row => row.sourceId.startsWith(prefix) && row.itemId === purchase.id && row.movement === "IN" &&
    !isEffectivelyReversed(rows, row.id));
  const receivedSoFar = round2(activeInwards.reduce((sum, row) => sum + row.quantity, 0));
  const remaining = round2(purchase.quantity - receivedSoFar);
  if (receivedQuantity > remaining) throw new Error(`Received quantity exceeds remaining bill quantity (${remaining} ${purchase.unit}).`);
  const sourceId = activeInwards.length === 0 ? prefix : `${prefix}:REC:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const movement = assignDocumentNumber(storage, createInventoryMovementEntry({
    sourceId, itemId: purchase.id, movement: "IN", quantity: receivedQuantity, unit: purchase.unit,
    to: "General Purchase Store", reason: `Received against bill ${purchase.billNo || purchase.id}: ${purchase.item}`,
  }), "SIN", rows);
  commitStorageTransaction(storage, { [MOVEMENT_KEY]: JSON.stringify([...rows, movement]) }, "general-purchase.stock.inward", purchase.id);
  return movement;
}


/** Records a supplier return as a separate stock OUT and payable debit; original purchase remains untouched. */
export function returnGeneralPurchaseStock(storage: Storage, purchase: GeneralPurchasePosting, returnedQuantity: number, date = todayLocal()): { movement: InventoryMovement; journal: JournalEntry; returnAmount: number } {
  if (!generalPurchaseIsStockItem(purchase)) throw new Error("Services cannot be returned through stock purchase return.");
  const purchaseJournal = readJournal(storage);
  const activePurchase = purchaseJournal.find(row => row.sourceId === `GENERAL-PURCHASE:${purchase.id}` && row.type === "PURCHASE" && !isEffectivelyReversed(purchaseJournal, row.id));
  if (!activePurchase) throw new Error("Return requires an active posted purchase bill.");
  const payableLine = activePurchase.lines.find(line => line.account.startsWith("Accounts Payable - "));
  if (!payableLine || normalizeSupplier(payableLine.account.slice("Accounts Payable - ".length)) !== normalizeSupplier(purchase.supplier)) {
    throw new Error("Purchase supplier does not match its accounting bill.");
  }
  if (!Number.isFinite(returnedQuantity) || returnedQuantity <= 0 || returnedQuantity > purchase.quantity) {
    throw new Error("Return quantity must be positive and cannot exceed the purchased quantity.");
  }
  if (date.length !== 10 || date[4] !== "-" || date[7] !== "-") throw new Error("Enter a valid return date.");
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || date > todayLocal()) throw new Error("Enter a valid return date that is not in the future.");
  if (date < purchase.date) throw new Error("Return date cannot be before the purchase date.");
  const movements = readInventoryMovements(storage);
  const inwardSource = `GENERAL-PURCHASE-INWARD:${purchase.id}`;
  const inwardRows = movements.filter(row => row.sourceId.startsWith(inwardSource) && row.itemId === purchase.id && row.movement === "IN" && !isEffectivelyReversed(movements, row.id));
  const receivedBalance = round2(inwardRows.reduce((sum, row) => sum + row.quantity, 0));
  const previousReturns = movements.filter(row => row.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchase.id}:`) && row.itemId === purchase.id);
  const returnedBalance = round2(previousReturns.reduce((sum, row) => sum + (row.movement === "OUT" ? row.quantity : row.movement === "IN" ? -row.quantity : 0), 0));
  const available = round2(receivedBalance - returnedBalance);
  if (returnedQuantity > available) throw new Error(`Return quantity exceeds available inward stock (${available} ${purchase.unit}).`);

  const taxable = round2(returnedQuantity * purchase.rate);
  const gst = purchase.quantity > 0 ? round2(purchase.gstAmount * returnedQuantity / purchase.quantity) : 0;
  const returnAmount = round2(taxable + gst);
  if (returnAmount <= 0 || returnAmount > round2(purchase.total)) throw new Error("Calculated return amount is invalid.");
  // A supplier return is valid even when the original bill has already been paid.
  // The debit to Accounts Payable then becomes a supplier credit balance that can
  // be refunded or offset against a future bill; stock and GST are reversed here.
  const returnId = `${purchase.id}-RET-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const movement = assignDocumentNumber(storage, createInventoryMovementEntry({
    sourceId: `GENERAL-PURCHASE-RETURN:${purchase.id}:${returnId}`,
    itemId: purchase.id, movement: "OUT", quantity: returnedQuantity, unit: purchase.unit,
    from: "General Purchase Store", reason: `Supplier return against bill ${purchase.billNo || purchase.id}: ${purchase.item}`,
  }), "SOUT", movements);
  const lines = [
    { account: `Accounts Payable - ${purchase.supplier.trim()}`, debit: returnAmount, credit: 0 },
    { account: generalPurchaseIsStockItem(purchase) ? "Inventory" : "Factory Expenses", debit: 0, credit: taxable },
    ...(gst > 0 ? [{ account: "Input GST (ITC pending review)", debit: 0, credit: gst }] : []),
  ];
  const journal = assignDocumentNumber(storage, createJournalEntry({
    sourceId: `GENERAL-PURCHASE-RETURN:${purchase.id}:${returnId}`,
    sourceModule: "general-purchase", type: "PURCHASE_RETURN", date,
    description: `Purchase return ${purchase.billNo || purchase.id}: ${returnedQuantity} ${purchase.unit} ${purchase.item}`,
    lines,
  }), "PRV", purchaseJournal);
  const journalRows = readJournal(storage);
  commitStorageTransaction(storage, {
    [MOVEMENT_KEY]: JSON.stringify([...movements, movement]),
    [JOURNAL_KEY]: JSON.stringify([...journalRows, journal]),
  }, "general-purchase.return", returnId);
  return { movement, journal, returnAmount };
}

/** Reverses one supplier return in both the accounting journal and stock ledger. */
export function reverseGeneralPurchaseReturn(storage: Storage, entryId: string, date = todayLocal()): { journal: JournalEntry; movement: InventoryMovement } {
  if (date.length !== 10 || date[4] !== "-" || date[7] !== "-") throw new Error("Enter a valid return reversal date.");
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || date > todayLocal()) {
    throw new Error("Enter a valid return reversal date that is not in the future.");
  }
  const journalRows = readJournal(storage);
  const original = journalRows.find(row => row.id === entryId);
  if (!original || original.sourceModule !== "general-purchase" || original.type !== "PURCHASE_RETURN"
    || !original.sourceId.startsWith("GENERAL-PURCHASE-RETURN:")) {
    throw new Error("Only an active General Purchase supplier return can be reversed here.");
  }
  if (date < original.date) throw new Error("Return reversal date cannot be before the original return date.");
  if (isEffectivelyReversed(journalRows, original.id)) {
    throw new Error("This supplier return has already been reversed.");
  }

  const movementRows = readInventoryMovements(storage);
  const originalMovement = movementRows.find(row => row.sourceId === original.sourceId && row.movement === "OUT");
  if (!originalMovement) throw new Error("The stock movement linked to this supplier return was not found.");
  if (isEffectivelyReversed(movementRows, originalMovement.id)) {
    throw new Error("The stock movement for this supplier return has already been reversed.");
  }

  const journalReversal = assignDocumentNumber(storage, reverseJournalEntry(original, date), "RV", journalRows);
  const movementReversal = assignDocumentNumber(storage, reverseInventoryMovementEntry(originalMovement), "SRV", movementRows);
  commitStorageTransaction(storage, {
    [JOURNAL_KEY]: JSON.stringify([...journalRows, journalReversal]),
    [MOVEMENT_KEY]: JSON.stringify([...movementRows, movementReversal]),
  }, "general-purchase.return.reverse", original.id);
  return { journal: journalReversal, movement: movementReversal };
}

/** Reversals are append-only. Call before editing/deleting an already-posted purchase. */
export function reverseGeneralPurchasePostings(storage: Storage, purchaseId: string, additionalChanges: Record<string, string> = {}): { journalReversed: boolean; stockReversed: number } {
  const journal = readJournal(storage);
  const movements = readInventoryMovements(storage);
  const sourceId = `GENERAL-PURCHASE:${purchaseId}`;
  const posted = journal.filter(row => (row.sourceId === sourceId && row.type === "PURCHASE") || (row.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchaseId}:`) && row.type === "PURCHASE_RETURN") || (row.sourceId.startsWith(`GENERAL-PURCHASE-PAYMENT:${purchaseId}:`) && row.type === "PURCHASE_PAYMENT") || (row.sourceId.startsWith(`GENERAL-PURCHASE-ADVANCE-ALLOCATION:${purchaseId}:`) && row.type === "PURCHASE_ADVANCE_ADJUSTMENT"));
  const inwardPrefix = `GENERAL-PURCHASE-INWARD:${purchaseId}`;
  const stock = movements.filter(row => ((row.sourceId === inwardPrefix || row.sourceId.startsWith(`${inwardPrefix}:`)) && row.itemId === purchaseId && row.movement === "IN") ||
    (row.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchaseId}:`) && row.itemId === purchaseId && row.movement === "OUT"));
  const nextJournal = [...journal];
  const nextMovements = [...movements];
  let journalReversed = false;
  for (const entry of posted) {
    if (isEffectivelyReversed(nextJournal, entry.id)) continue;
    nextJournal.push(assignDocumentNumber(storage, reverseJournalEntry(entry), "RV", nextJournal));
    journalReversed = true;
  }
  for (const movement of stock) {
    if (isEffectivelyReversed(nextMovements, movement.id)) continue;
    nextMovements.push(assignDocumentNumber(storage, reverseInventoryMovementEntry(movement), "SRV", nextMovements));
  }
  if (journalReversed || nextMovements.length !== movements.length) {
    commitStorageTransaction(storage, {
      [JOURNAL_KEY]: JSON.stringify(nextJournal),
      [MOVEMENT_KEY]: JSON.stringify(nextMovements),
      ...additionalChanges,
    }, "general-purchase.reverse", purchaseId);
  } else if (Object.keys(additionalChanges).length) {
    commitStorageTransaction(storage, additionalChanges, "general-purchase.record.update", purchaseId);
  }
  return { journalReversed, stockReversed: nextMovements.length - movements.length };
}


/** Reverses all old bill-linked postings and posts the revised bill in one rollback-protected storage transaction. */
export function replaceGeneralPurchasePostings(storage: Storage, purchase: GeneralPurchasePosting, additionalChanges: Record<string, string> = {}): JournalEntry {
  const journal = readJournal(storage);
  const movements = readInventoryMovements(storage);
  const sourceId = `GENERAL-PURCHASE:${purchase.id}`;
  const posted = journal.filter(row => (row.sourceId === sourceId && row.type === "PURCHASE") ||
    (row.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchase.id}:`) && row.type === "PURCHASE_RETURN") ||
    (row.sourceId.startsWith(`GENERAL-PURCHASE-PAYMENT:${purchase.id}:`) && row.type === "PURCHASE_PAYMENT") ||
    (row.sourceId.startsWith(`GENERAL-PURCHASE-ADVANCE-ALLOCATION:${purchase.id}:`) && row.type === "PURCHASE_ADVANCE_ADJUSTMENT"));
  const inwardPrefix = `GENERAL-PURCHASE-INWARD:${purchase.id}`;
  const stock = movements.filter(row => ((row.sourceId === inwardPrefix || row.sourceId.startsWith(`${inwardPrefix}:`)) && row.itemId === purchase.id && row.movement === "IN") ||
    (row.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchase.id}:`) && row.itemId === purchase.id && row.movement === "OUT"));
  const nextJournal = [...journal];
  const nextMovements = [...movements];
  for (const entry of posted) if (!isEffectivelyReversed(nextJournal, entry.id)) nextJournal.push(assignDocumentNumber(storage, reverseJournalEntry(entry), "RV", nextJournal));
  for (const movement of stock) if (!isEffectivelyReversed(nextMovements, movement.id)) nextMovements.push(assignDocumentNumber(storage, reverseInventoryMovementEntry(movement), "SRV", nextMovements));
  const entry = assignDocumentNumber(storage, createGeneralPurchaseJournal(purchase), "JV", nextJournal);
  if (nextJournal.some(row => row.sourceId === sourceId && row.type === "PURCHASE" && !isEffectivelyReversed(nextJournal, row.id))) {
    throw new Error("This General Purchase is already posted to accounting.");
  }
  commitStorageTransaction(storage, {
    [JOURNAL_KEY]: JSON.stringify([...nextJournal, entry]),
    [MOVEMENT_KEY]: JSON.stringify(nextMovements),
    ...additionalChanges,
  }, "general-purchase.replace", purchase.id);
  return entry;
}

export type GeneralPurchaseSupplierReconciliation = { supplier: string; billCredits: number; reversalDebits: number; reversalCredits: number; purchaseReturnDebits: number; paymentDebits: number; advanceAdjustments: number; netPayable: number; entries: number };

/** Net supplier liability from General Purchase journal postings, including append-only reversals. */
export function buildGeneralPurchaseSupplierReconciliation(journal: JournalEntry[]): GeneralPurchaseSupplierReconciliation[] {
  const suppliers = new Map<string, GeneralPurchaseSupplierReconciliation>();
  for (const entry of journal) {
    if (entry.sourceModule !== "general-purchase") continue;
    const payable = entry.lines.find(line => line.account.startsWith("Accounts Payable - "));
    if (!payable) continue;
    const supplier = payable.account.slice("Accounts Payable - ".length).trim();
    if (!supplier) continue;
    const key = supplier.toLocaleLowerCase().replace(/\s+/g, " ");
    const row = suppliers.get(key) ?? { supplier, billCredits: 0, reversalDebits: 0, reversalCredits: 0, purchaseReturnDebits: 0, paymentDebits: 0, advanceAdjustments: 0, netPayable: 0, entries: 0 };
    if (entry.type === "PURCHASE") row.billCredits = round2(row.billCredits + payable.credit);
    else if (entry.type === "PURCHASE_RETURN") row.purchaseReturnDebits = round2(row.purchaseReturnDebits + payable.debit);
    else if (entry.type === "PURCHASE_PAYMENT") row.paymentDebits = round2(row.paymentDebits + payable.debit);
    else if (entry.type === "PURCHASE_ADVANCE_ADJUSTMENT") row.advanceAdjustments = round2(row.advanceAdjustments + payable.debit);
    else if (entry.type === "REVERSAL") {
      row.reversalDebits = round2(row.reversalDebits + payable.debit);
      row.reversalCredits = round2(row.reversalCredits + payable.credit);
    }
    row.netPayable = round2(row.netPayable + payable.credit - payable.debit);
    row.entries += 1;
    suppliers.set(key, row);
  }
  return [...suppliers.values()].sort((a, b) => a.supplier.localeCompare(b.supplier));
}
/** Total positive General Purchase liability, netted within each supplier but never across suppliers. */
export function generalPurchaseTotalOutstanding(journal: JournalEntry[]): number {
  return round2(buildGeneralPurchaseSupplierReconciliation(journal)
    .reduce((total, supplier) => total + Math.max(0, supplier.netPayable), 0));
}
