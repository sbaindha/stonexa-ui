import { assignDocumentNumber } from "./documentNumbering";
import { commitStorageTransaction, createJournalEntry, readJournal, reverseJournalEntry, type JournalEntry } from "./erpTransactions";
import type { GeneralPurchasePosting } from "./generalPurchaseIntegration";

const JOURNAL_KEY = "stonexa-accounting-journal-v1";
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const validDate = (value: string) => {
  if (value.length !== 10 || value[4] !== "-" || value[7] !== "-") return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const todayLocal = () => { const date = new Date(); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 10); };
const notFutureDate = (value: string) => value <= todayLocal();
const normalizeSupplier = (supplier: string) => supplier.trim().toLocaleLowerCase().replace(/\s+/g, " ");
const supplierAccount = (supplier: string) => `Supplier Advances - ${supplier.trim()}`;
const findSupplierAdvanceAccount = (journal: JournalEntry[], supplier: string) => {
  const normalized = normalizeSupplier(supplier);
  return journal.flatMap(entry => entry.lines).find(line => line.account.startsWith("Supplier Advances - ") &&
    normalizeSupplier(line.account.slice("Supplier Advances - ".length)) === normalized)?.account ?? supplierAccount(supplier);
};
const payableAccount = (supplier: string) => `Accounts Payable - ${supplier.trim()}`;
const advancePrefix = (supplier: string) => `GENERAL-PURCHASE-ADVANCE:${supplier.trim().toLocaleLowerCase()}:`;

export type GeneralPurchasePaymentMode = "Cash" | "Bank" | "UPI" | "Cheque" | "NEFT/RTGS";
export type GeneralPurchasePaymentInput = { purchaseId: string; supplier: string; date: string; amount: number; mode: GeneralPurchasePaymentMode; reference?: string };

export function generalPurchaseOutstanding(journal: JournalEntry[], purchaseId: string): number {
  const base = `GENERAL-PURCHASE:${purchaseId}`;
  const related = journal.filter(entry => entry.sourceModule === "general-purchase" && entry.type !== "REVERSAL" && (
    (entry.sourceId === base && entry.type === "PURCHASE") ||
    (entry.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchaseId}:`) && entry.type === "PURCHASE_RETURN") ||
    (entry.sourceId.startsWith(`GENERAL-PURCHASE-PAYMENT:${purchaseId}:`) && entry.type === "PURCHASE_PAYMENT") ||
    (entry.sourceId.startsWith(`GENERAL-PURCHASE-ADVANCE-ALLOCATION:${purchaseId}:`) && entry.type === "PURCHASE_ADVANCE_ADJUSTMENT")
  ));
  const ids = new Set(related.map(entry => entry.id));
  const amount = related.reduce((sum, entry) => {
    const line = entry.lines.find(item => item.account.startsWith("Accounts Payable - "));
    return sum + (line?.credit ?? 0) - (line?.debit ?? 0);
  }, 0);
  const reversals = journal.filter(entry => entry.sourceModule === "general-purchase" && entry.type === "REVERSAL" && entry.reverses && ids.has(entry.reverses)).reduce((sum, entry) => {
    const line = entry.lines.find(item => item.account.startsWith("Accounts Payable - "));
    return sum + (line?.credit ?? 0) - (line?.debit ?? 0);
  }, 0);
  return round2(amount + reversals);
}

function hasDuplicateReference(rows: JournalEntry[], supplier: string, reference: string): boolean {
  const normalizedReference = reference.trim().toLocaleLowerCase();
  const normalizedParty = normalizeSupplier(supplier);
  if (!normalizedReference) return false;
  return rows.some(entry => {
    if (entry.sourceModule !== "general-purchase" || !["PURCHASE_PAYMENT", "PURCHASE_ADVANCE"].includes(entry.type)) return false;
    if (rows.some(reversal => reversal.type === "REVERSAL" && reversal.reverses === entry.id)) return false;
    const prefix = entry.type === "PURCHASE_PAYMENT" ? "Accounts Payable - " : "Supplier Advances - ";
    const partyLine = entry.lines.find(line => line.account.startsWith(prefix));
    if (!partyLine || normalizeSupplier(partyLine.account.slice(prefix.length)) !== normalizedParty) return false;
    const marker = entry.description.lastIndexOf(" · Ref ");
    return marker >= 0 && entry.description.slice(marker + 7).trim().toLocaleLowerCase() === normalizedReference;
  });
}

export function postGeneralPurchasePayment(storage: Storage, purchase: GeneralPurchasePosting, input: Omit<GeneralPurchasePaymentInput, "purchaseId" | "supplier">): JournalEntry {
  const amount = round2(input.amount), reference = (input.reference ?? "").trim();
  if (!validDate(input.date) || !notFutureDate(input.date)) throw new Error("Enter a valid payment date that is not in the future.");
  if (input.date < purchase.date) throw new Error("Payment date cannot be before the purchase date.");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Payment amount must be greater than zero.");
  if (!["Cash", "Bank", "UPI", "Cheque", "NEFT/RTGS"].includes(input.mode)) throw new Error("Select a valid payment mode.");
  if (input.mode !== "Cash" && !reference) throw new Error("A transaction reference is required for non-cash payments.");
  const rows = readJournal(storage);
  if (hasDuplicateReference(rows, purchase.supplier, reference)) throw new Error("This supplier transaction reference has already been recorded.");
  const purchasePosting = rows.find(entry => entry.sourceId === `GENERAL-PURCHASE:${purchase.id}` && entry.type === "PURCHASE" &&
    !rows.some(reversal => reversal.type === "REVERSAL" && reversal.reverses === entry.id));
  if (!purchasePosting) throw new Error("Payment requires an active posted purchase bill.");
  const payable = purchasePosting.lines.find(line => line.account.startsWith("Accounts Payable - "));
  if (!payable || normalizeSupplier(payable.account.slice("Accounts Payable - ".length)) !== normalizeSupplier(purchase.supplier)) {
    throw new Error("Purchase supplier does not match its accounting bill.");
  }
  const outstanding = generalPurchaseOutstanding(rows, purchase.id);
  if (outstanding <= 0) throw new Error("There is no outstanding amount against this purchase.");
  if (amount > outstanding) throw new Error(`Payment exceeds outstanding amount (${outstanding.toFixed(2)}).`);
  const paymentId = `${purchase.id}-PAY-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const entry = assignDocumentNumber(storage, createJournalEntry({
    sourceId: `GENERAL-PURCHASE-PAYMENT:${purchase.id}:${paymentId}`, sourceModule: "general-purchase", type: "PURCHASE_PAYMENT", date: input.date,
    description: `Supplier payment for bill ${purchase.billNo || purchase.id} · ${input.mode}${reference ? ` · Ref ${reference}` : ""}`,
    lines: [{ account: payableAccount(purchase.supplier), debit: amount, credit: 0 }, { account: "Cash & Bank", debit: 0, credit: amount }],
  }), "PV", rows);
  commitStorageTransaction(storage, { [JOURNAL_KEY]: JSON.stringify([...rows, entry]) }, "general-purchase.payment", paymentId);
  return entry;
}

export function listGeneralPurchasePayments(journal: JournalEntry[], purchaseId?: string): JournalEntry[] {
  return journal.filter(entry => entry.sourceModule === "general-purchase" && entry.type === "PURCHASE_PAYMENT" &&
    (!purchaseId || entry.sourceId.startsWith(`GENERAL-PURCHASE-PAYMENT:${purchaseId}:`)) &&
    !journal.some(reversal => reversal.type === "REVERSAL" && reversal.reverses === entry.id)
  ).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export function postGeneralPurchaseAdvance(storage: Storage, input: { supplier: string; date: string; amount: number; mode: GeneralPurchasePaymentMode; reference?: string }): JournalEntry {
  const supplier = input.supplier.trim(), amount = round2(input.amount), reference = (input.reference ?? "").trim();
  if (!supplier) throw new Error("Select a supplier for the advance.");
  if (!validDate(input.date) || !notFutureDate(input.date)) throw new Error("Enter a valid advance date that is not in the future.");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Advance amount must be greater than zero.");
  if (!["Cash", "Bank", "UPI", "Cheque", "NEFT/RTGS"].includes(input.mode)) throw new Error("Select a valid payment mode.");
  if (input.mode !== "Cash" && !reference) throw new Error("A transaction reference is required for non-cash payments.");
  const rows = readJournal(storage);
  if (hasDuplicateReference(rows, supplier, reference)) throw new Error("This supplier transaction reference has already been recorded.");
  const id = `ADV-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const advanceAccount = findSupplierAdvanceAccount(rows, supplier);
  const entry = assignDocumentNumber(storage, createJournalEntry({
    sourceId: `${advancePrefix(supplier)}${id}`, sourceModule: "general-purchase", type: "PURCHASE_ADVANCE", date: input.date,
    description: `Supplier advance · ${input.mode}${reference ? ` · Ref ${reference}` : ""}`,
    lines: [{ account: advanceAccount, debit: amount, credit: 0 }, { account: "Cash & Bank", debit: 0, credit: amount }],
  }), "ADV", rows);
  commitStorageTransaction(storage, { [JOURNAL_KEY]: JSON.stringify([...rows, entry]) }, "general-purchase.advance", id);
  return entry;
}

export function generalPurchaseSupplierAdvanceBalance(journal: JournalEntry[], supplier: string): number {
  const normalized = normalizeSupplier(supplier);
  const isSupplierAccount = (account: string) => account.startsWith("Supplier Advances - ") &&
    normalizeSupplier(account.slice("Supplier Advances - ".length)) === normalized;
  const originals = journal.filter(entry => entry.sourceModule === "general-purchase" &&
    (entry.type === "PURCHASE_ADVANCE" || entry.type === "PURCHASE_ADVANCE_ADJUSTMENT") &&
    entry.lines.some(line => isSupplierAccount(line.account)));
  const ids = new Set(originals.map(entry => entry.id));
  const relevant = [...originals, ...journal.filter(entry => entry.sourceModule === "general-purchase" &&
    entry.type === "REVERSAL" && entry.reverses && ids.has(entry.reverses))];
  const total = originals.reduce((sum, entry) => {
    const line = entry.lines.find(item => isSupplierAccount(item.account));
    return sum + (line?.debit ?? 0) - (line?.credit ?? 0);
  }, 0);
  const reversals = relevant.filter(entry => entry.type === "REVERSAL" && entry.reverses && ids.has(entry.reverses)).reduce((sum, entry) => {
    const line = entry.lines.find(item => isSupplierAccount(item.account));
    return sum + (line?.debit ?? 0) - (line?.credit ?? 0);
  }, 0);
  return round2(total + reversals);
}

export function allocateGeneralPurchaseAdvance(storage: Storage, purchase: GeneralPurchasePosting, amount: number, date: string): JournalEntry {
  const value = round2(amount);
  if (!validDate(date) || !notFutureDate(date)) throw new Error("Enter a valid adjustment date that is not in the future.");
  if (date < purchase.date) throw new Error("Advance adjustment date cannot be before the purchase date.");
  if (!Number.isFinite(value) || value <= 0) throw new Error("Adjustment amount must be greater than zero.");
  const rows = readJournal(storage);
  const purchasePosting = rows.find(entry => entry.sourceId === `GENERAL-PURCHASE:${purchase.id}` && entry.type === "PURCHASE" &&
    !rows.some(reversal => reversal.type === "REVERSAL" && reversal.reverses === entry.id));
  if (!purchasePosting) throw new Error("Advance allocation requires an active posted purchase bill.");
  const payable = purchasePosting.lines.find(line => line.account.startsWith("Accounts Payable - "));
  if (!payable || normalizeSupplier(payable.account.slice("Accounts Payable - ".length)) !== normalizeSupplier(purchase.supplier)) {
    throw new Error("Purchase supplier does not match its accounting bill.");
  }
  const available = generalPurchaseSupplierAdvanceBalance(rows, purchase.supplier);
  const advanceAccount = findSupplierAdvanceAccount(rows, purchase.supplier);
  const outstanding = generalPurchaseOutstanding(rows, purchase.id);
  if (value > available) throw new Error(`Adjustment exceeds available supplier advance (${available.toFixed(2)}).`);
  if (value > outstanding) throw new Error(`Adjustment exceeds bill outstanding (${outstanding.toFixed(2)}).`);
  const id = `${purchase.id}-ADJ-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const entry = assignDocumentNumber(storage, createJournalEntry({
    sourceId: `GENERAL-PURCHASE-ADVANCE-ALLOCATION:${purchase.id}:${id}`, sourceModule: "general-purchase", type: "PURCHASE_ADVANCE_ADJUSTMENT", date,
    description: `Supplier advance adjusted against bill ${purchase.billNo || purchase.id}`,
    lines: [{ account: payableAccount(purchase.supplier), debit: value, credit: 0 }, { account: advanceAccount, debit: 0, credit: value }],
  }), "AADJ", rows);
  commitStorageTransaction(storage, { [JOURNAL_KEY]: JSON.stringify([...rows, entry]) }, "general-purchase.advance.allocate", id);
  return entry;
}

export function listGeneralPurchaseAdvances(journal: JournalEntry[]): JournalEntry[] {
  return journal.filter(entry => entry.sourceModule === "general-purchase" && entry.type === "PURCHASE_ADVANCE" &&
    !journal.some(reversal => reversal.type === "REVERSAL" && reversal.reverses === entry.id)
  ).sort((a, b) => b.date.localeCompare(a.date));
}

/** Appends one reversal for a supplier payment, advance or advance allocation. */
export function reverseGeneralPurchaseSettlement(storage: Storage, entryId: string, date: string): JournalEntry {
  if (!validDate(date) || !notFutureDate(date)) throw new Error("Enter a valid reversal date that is not in the future.");
  const rows = readJournal(storage);
  const original = rows.find(entry => entry.id === entryId);
  if (!original || original.sourceModule !== "general-purchase" ||
      !["PURCHASE_PAYMENT", "PURCHASE_ADVANCE", "PURCHASE_ADVANCE_ADJUSTMENT"].includes(original.type)) {
    throw new Error("Only an active General Purchase payment, advance or advance adjustment can be reversed here.");
  }
  if (date < original.date) throw new Error("Reversal date cannot be before the original transaction date.");
  if (rows.some(entry => entry.type === "REVERSAL" && entry.reverses === original.id)) {
    throw new Error("This transaction has already been reversed.");
  }
  if (original.type === "PURCHASE_ADVANCE") {
    const advanceLine = original.lines.find(line => line.account.startsWith("Supplier Advances - "));
    const supplier = advanceLine?.account.slice("Supplier Advances - ".length).trim() ?? "";
    const advanceAmount = advanceLine ? advanceLine.debit - advanceLine.credit : 0;
    // Supplier advances are pooled by supplier, not earmarked to one bill or advance receipt.
    // Permit reversal when the remaining pooled balance can absorb the full reversal;
    // otherwise the supplier advance ledger would become negative.
    if (!supplier || advanceAmount <= 0 ||
        generalPurchaseSupplierAdvanceBalance(rows, supplier) + 0.005 < advanceAmount) {
      throw new Error("Advance has already been used. Reverse active supplier advance allocations or reallocate them before reversing this advance; the remaining supplier balance is insufficient.");
    }
  }
  const reversal = assignDocumentNumber(storage, reverseJournalEntry(original, date), "RV", rows);
  commitStorageTransaction(storage, { [JOURNAL_KEY]: JSON.stringify([...rows, reversal]) },
    "general-purchase.settlement.reverse", original.id);
  return reversal;
}
