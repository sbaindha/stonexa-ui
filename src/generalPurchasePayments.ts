import { commitStorageTransaction, createJournalEntry, readJournal, type JournalEntry } from "./erpTransactions";
import type { GeneralPurchasePosting } from "./generalPurchaseIntegration";

const JOURNAL_KEY = "stonexa-accounting-journal-v1";
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const validDate = (value: string) => {
  if (value.length !== 10 || value[4] !== "-" || value[7] !== "-") return false;
  const date = new Date(`${value}T00:00:00`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export type GeneralPurchasePaymentMode = "Cash" | "Bank" | "UPI" | "Cheque" | "NEFT/RTGS";
export type GeneralPurchasePaymentInput = {
  purchaseId: string; supplier: string; date: string; amount: number;
  mode: GeneralPurchasePaymentMode; reference?: string;
};

export function generalPurchaseOutstanding(journal: JournalEntry[], purchaseId: string): number {
  const base = `GENERAL-PURCHASE:${purchaseId}`;
  const related = journal.filter(entry => entry.type !== "REVERSAL" && (\n    entry.sourceId === base ||
    entry.sourceId.startsWith(`GENERAL-PURCHASE-RETURN:${purchaseId}:`) ||
    entry.sourceId.startsWith(`GENERAL-PURCHASE-PAYMENT:${purchaseId}:`)
  );
  const ids = new Set(related.map(entry => entry.id));
  return round2(related.reduce((sum, entry) => {
    const line = entry.lines.find(item => item.account.startsWith("Accounts Payable - "));
    return sum + (line?.credit ?? 0) - (line?.debit ?? 0);
  }, 0) + journal.filter(entry => entry.type === "REVERSAL" && entry.reverses && ids.has(entry.reverses)).reduce((sum, entry) => {
    const line = entry.lines.find(item => item.account.startsWith("Accounts Payable - "));
    return sum + (line?.credit ?? 0) - (line?.debit ?? 0);
  }, 0));
}

export function postGeneralPurchasePayment(storage: Storage, purchase: GeneralPurchasePosting, input: Omit<GeneralPurchasePaymentInput, "purchaseId" | "supplier">): JournalEntry {
  const date = input.date;
  const amount = round2(input.amount);
  const mode = input.mode;
  const reference = (input.reference ?? "").trim();
  if (!validDate(date)) throw new Error("Enter a valid payment date.");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Payment amount must be greater than zero.");
  if (!["Cash", "Bank", "UPI", "Cheque", "NEFT/RTGS"].includes(mode)) throw new Error("Select a valid payment mode.");
  const rows = readJournal(storage);
  const outstanding = generalPurchaseOutstanding(rows, purchase.id);
  if (outstanding <= 0) throw new Error("There is no outstanding amount against this purchase.");
  if (amount > outstanding) throw new Error(`Payment exceeds outstanding amount (${outstanding.toFixed(2)}).`);
  const paymentId = `${purchase.id}-PAY-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const entry = createJournalEntry({
    sourceId: `GENERAL-PURCHASE-PAYMENT:${purchase.id}:${paymentId}`,
    sourceModule: "general-purchase", type: "PURCHASE_PAYMENT", date,
    description: `Supplier payment for bill ${purchase.billNo || purchase.id} · ${mode}${reference ? ` · Ref ${reference}` : ""}`,
    lines: [
      { account: `Accounts Payable - ${purchase.supplier.trim()}`, debit: amount, credit: 0 },
      { account: "Cash & Bank" , debit: 0, credit: amount },
    ],
  });
  commitStorageTransaction(storage, { [JOURNAL_KEY]: JSON.stringify([...rows, entry]) }, "general-purchase.payment", paymentId);
  return entry;
}

export function listGeneralPurchasePayments(journal: JournalEntry[], purchaseId?: string): JournalEntry[] {
  return journal.filter(entry => entry.type === "PURCHASE_PAYMENT" &&
    (!purchaseId || entry.sourceId.startsWith(`GENERAL-PURCHASE-PAYMENT:${purchaseId}:`)) &&
    !journal.some(reversal => reversal.type === "REVERSAL" && reversal.reverses === entry.id)
  ).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}
