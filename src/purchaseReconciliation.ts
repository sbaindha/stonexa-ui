import { calculateAdvanceBalances } from "./advanceAdjustments";
import { validateJournalLines, type JournalEntry, type JournalLine } from "./erpTransactions";
import { billStatutoryAmounts, draftBills, type GstTreatment } from "./phase2Purchase";

export type ReconciliationPayment = { amount?: string | number; isAdvance?: boolean };
export type ReconciliationAdvanceAdjustment = { amount?: string | number; accountingVoucherId?: string; reversedAt?: string };
export type ReconciliationDraft = {
  id?: string;
  date?: string;
  supplier?: string;
  status?: string;
  supplierBill?: {
    invoiceNo?: string;
    billDate?: string;
    taxableAmount?: string | number;
    gstRate?: string | number;
    freight?: string | number;
    freightMode?: string;
    loadingExpense?: string | number;
    royalty?: string | number;
    otherExpense?: string | number;
    transporterBillNo?: string;
    transporterName?: string;
    gstTreatment?: GstTreatment;
    itcEligible?: boolean;
    tdsRate?: string | number;
    tdsSection?: string;
  };
  supplierBills?: ReconciliationDraft["supplierBill"][];
  purchaseReturns?: Array<{ amount?: string | number }>;
  supplierNotes?: Array<{ kind?: string; amount?: string | number; billId?: string }>;
  payments?: ReconciliationPayment[];
  advanceAdjustments?: ReconciliationAdvanceAdjustment[];
  transporterPayments?: ReconciliationPayment[];
};
export type ReconciliationRow = {
  purchaseId: string;
  date: string;
  supplier: string;
  invoiceNo: string;
  supplierPayable: number;
  supplierPaid: number;
  supplierOutstanding: number;
  supplierCredit: number;
  advanceReceived: number;
  advanceAdjusted: number;
  advanceAvailable: number;
  advanceAdjustableNow: number;
  gstAmount: number;
  itcAmount: number;
  tdsAmount: number;
  returnsAmount: number;
  debitNotesAmount: number;
  creditNotesAmount: number;
  transporter: string;
  transporterBillNo: string;
  transporterPayable: number;
  transporterPaid: number;
  transporterOutstanding: number;
  warnings: string[];
};
const amount = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) && n > 0 ? n : 0; };
const key = (v: string) => v.trim().toLocaleLowerCase().replace(/\s+/g, " ");
const sumPayments = (payments: ReconciliationPayment[] | undefined) => (payments || []).reduce((sum, p) => sum + amount(p?.amount), 0);

/** Derives bill/payment reconciliation without mutating stored purchase or payment records. */
export function buildPurchaseReconciliation(drafts: ReconciliationDraft[]): ReconciliationRow[] {
  const eligible = drafts.filter(d => d.status === "Inwarded" && draftBills(d).length > 0);
  const supplierInvoiceCounts = new Map<string, number>();
  const transporterBillCounts = new Map<string, number>();
  for (const d of eligible) {
    for (const b of draftBills(d)) {
      const invoice = key(b.invoiceNo || "");
      if (invoice) {
        const k = `${key(d.supplier || "Unknown supplier")}::${invoice}`;
        supplierInvoiceCounts.set(k, (supplierInvoiceCounts.get(k) || 0) + 1);
      }
      const transporterBill = key(b.transporterBillNo || "");
      const transporter = key(b.transporterName || "");
      if (b.freightMode === "transporter_bill" && transporter && transporterBill) {
        const k = `${transporter}::${transporterBill}`;
        transporterBillCounts.set(k, (transporterBillCounts.get(k) || 0) + 1);
      }
    }
  }
  return eligible.map(d => {
    const bills = draftBills(d).map(b => ({ bill: b, amounts: billStatutoryAmounts(b) }));
    const b = bills[0].bill;
    const round = (n: number) => round2(n);
    const validGstRate = bills.every(item => { const r = Number(item.bill.gstRate ?? 0); return Number.isFinite(r) && r >= 0 && r <= 100; });
    const validFreightMode = bills.every(item => item.bill.freightMode === undefined || item.bill.freightMode === "purchase_bill" || item.bill.freightMode === "transporter_bill");
    const separateFreight = bills.some(item => item.bill.freightMode === "transporter_bill");
    const returnsAmount = (d.purchaseReturns || []).reduce((sum, item) => sum + amount(item.amount), 0);
    const creditNotes = (d.supplierNotes || []).filter(n => n.kind === "CREDIT").reduce((sum, item) => sum + amount(item.amount), 0);
    const debitNotes = (d.supplierNotes || []).filter(n => n.kind === "DEBIT").reduce((sum, item) => sum + amount(item.amount), 0);
    const grossPayable = round(bills.reduce((sum, item) => sum + item.amounts.grossPayable, 0));
    const tds = round(bills.reduce((sum, item) => sum + item.amounts.tds, 0));
    const itc = round(bills.reduce((sum, item) => sum + item.amounts.itc, 0));
    const supplierPayable = Math.max(0, round(grossPayable - tds - returnsAmount - creditNotes + debitNotes));
    const transporterPayable = round(bills.reduce((sum, item) => sum + item.amounts.transporterPayable, 0));
    const supplierPayments = d.payments || [];
    const nonAdvancePaid = supplierPayments.filter(payment => !payment.isAdvance).reduce((sum, payment) => sum + amount(payment.amount), 0);
    const advance = calculateAdvanceBalances(supplierPayments, [], supplierPayable, nonAdvancePaid);
    const advanceReceived = advance.received;
    // Only journal-posted allocations reduce AP. Unposted/legacy rows remain
    // available for migration and must not silently change payable reconciliation.
    const advanceAdjusted = round((d.advanceAdjustments || [])
      .filter(adjustment => !adjustment.reversedAt && !!adjustment.accountingVoucherId)
      .reduce((sum, adjustment) => sum + amount(adjustment.amount), 0));
    const advanceAvailable = Math.max(0, round(advanceReceived - advanceAdjusted));
    const advanceAdjustableNow = Math.min(advanceAvailable, Math.max(0, round(supplierPayable - nonAdvancePaid - advanceAdjusted)));
    const supplierPaid = round(nonAdvancePaid + advanceAdjusted);
    const transporterPaid = sumPayments(d.transporterPayments);
    const supplierOutstanding = supplierPayable - supplierPaid;
    const transporterOutstanding = transporterPayable - transporterPaid;
    const supplier = d.supplier?.trim() || "Unknown supplier";
    const invoiceNo = bills.map(item => item.bill.invoiceNo?.trim()).filter(Boolean).join(", ");
    const transporterBillNo = bills.map(item => item.bill.transporterBillNo?.trim()).filter(Boolean).join(", ");
    const transporter = bills.map(item => item.bill.transporterName?.trim()).filter(Boolean).join(", ");
    const warnings: string[] = [];
    if (!validFreightMode) warnings.push("Invalid freight billing mode");
    if (!validGstRate) warnings.push("Invalid GST rate");
    if (!invoiceNo) warnings.push("Missing supplier invoice number");
    else if (bills.some(item => (supplierInvoiceCounts.get(`${key(supplier)}::${key(item.bill.invoiceNo || "")}`) || 0) > 1)) warnings.push("Duplicate supplier invoice");
    if (separateFreight && transporterPayable > 0) {
      if (!transporter) warnings.push("Missing transporter details");
      if (!transporterBillNo) warnings.push("Missing transporter bill number");
      else if (bills.some(item => item.bill.freightMode === "transporter_bill" && (transporterBillCounts.get(`${key(item.bill.transporterName || "")}::${key(item.bill.transporterBillNo || "")}`) || 0) > 1)) warnings.push("Duplicate transporter bill");
    }
    if (advanceAdjusted - advanceReceived > 0.005) warnings.push("Advance adjustment exceeds recorded advance");
    else if (advanceAdjusted > supplierPayable - nonAdvancePaid + 0.005) warnings.push("Advance adjustment exceeds bill payable");
    if (supplierPaid - supplierPayable > 0.005) warnings.push("Supplier overpayment");
    if (transporterPaid - transporterPayable > 0.005) warnings.push("Transporter overpayment");
    return {
      purchaseId: d.id || "—", date: b.billDate || d.date || "", supplier, invoiceNo,
      supplierPayable, supplierPaid, supplierOutstanding,
      supplierCredit: Math.max(0, round(-supplierOutstanding)),
      advanceReceived, advanceAdjusted, advanceAvailable, advanceAdjustableNow,
      gstAmount: round(bills.reduce((sum, item) => sum + item.amounts.gst, 0)),
      itcAmount: itc, tdsAmount: tds, returnsAmount: round(returnsAmount),
      debitNotesAmount: round(debitNotes), creditNotesAmount: round(creditNotes),
      transporter: transporter || (separateFreight ? "Unmapped transporter" : "—"), transporterBillNo,
      transporterPayable, transporterPaid, transporterOutstanding, warnings,
    };
  });
}

export interface SupplierAdvanceRow {
  supplier: string;
  purchases: number;
  advanceReceived: number;
  advanceAdjusted: number;
  advanceAvailable: number;
}

export function buildSupplierAdvances(drafts: ReconciliationDraft[]): SupplierAdvanceRow[] {
  const bySupplier = new Map<string, SupplierAdvanceRow>();
  for (const d of drafts) {
    const supplier = (d.supplier || "").trim();
    if (!supplier) continue;
    const postedAdjustments = (d.advanceAdjustments || []).filter(adjustment => !adjustment.reversedAt && !!adjustment.accountingVoucherId);
    const balances = calculateAdvanceBalances(d.payments || [], postedAdjustments);
    if (balances.received <= 0 && balances.adjusted <= 0) continue;
    const row = bySupplier.get(key(supplier)) || { supplier, purchases: 0, advanceReceived: 0, advanceAdjusted: 0, advanceAvailable: 0 };
    row.purchases += 1;
    row.advanceReceived = round2(row.advanceReceived + balances.received);
    row.advanceAdjusted = round2(row.advanceAdjusted + balances.adjusted);
    row.advanceAvailable = round2(row.advanceAvailable + balances.available);
    bySupplier.set(key(supplier), row);
  }
  return [...bySupplier.values()].sort((a, b) => a.supplier.localeCompare(b.supplier));
}

export interface SupplierLedgerMatch {
  supplier: string;
  billPayable: number;
  billPaid: number;
  billOutstanding: number;
  ledgerCredit: number;
  ledgerDebit: number;
  ledgerNet: number;
  difference: number;
  matched: boolean;
  moduleLedgerNet: number;
  moduleLedgerDifference: number;
  moduleLedgerMatched: boolean;
}

const parseMoney = (value: unknown) => Number(String(value ?? "").replace(/[^0-9.-]/g, "")) || 0;

/** Compares reconciliation payables with purchase-scoped journal AP lines and module ledger creditor rows. */
export function buildSupplierLedgerMatches(rows: ReconciliationRow[], journal: JournalEntry[], moduleLedgerRows: string[][] = []): SupplierLedgerMatch[] {
  const bySupplier = new Map<string, SupplierLedgerMatch>();
  const get = (supplier: string) => {
    const k = key(supplier);
    if (!bySupplier.has(k)) {
      bySupplier.set(k, { supplier, billPayable: 0, billPaid: 0, billOutstanding: 0, ledgerCredit: 0, ledgerDebit: 0, ledgerNet: 0, difference: 0, matched: true, moduleLedgerNet: 0, moduleLedgerDifference: 0, moduleLedgerMatched: true });
    }
    return bySupplier.get(k)!;
  };
  for (const r of rows) {
    const m = get(r.supplier);
    m.billPayable = round2(m.billPayable + r.supplierPayable);
    m.billPaid = round2(m.billPaid + r.supplierPaid);
  }
  const purchaseVoucherIds = new Set<string>();
  const withModuleRows = new Set<string>();
  for (const entry of journal) {
    const sourceModule = String(entry.sourceModule || "").toLowerCase();
    if (sourceModule !== "blockpurchase" && sourceModule !== "purchase" && sourceModule !== "general-purchase" && !/purchase|transporter/i.test(entry.description || "")) continue;
    if (entry.sourceId) purchaseVoucherIds.add(entry.sourceId);
    for (const line of entry.lines || []) {
      const supplier = /^accounts payable - (.+)$/i.exec((line.account || "").trim())?.[1].trim();
      if (!supplier) continue;
      const m = get(supplier);
      m.ledgerCredit = round2(m.ledgerCredit + (Number(line.credit) || 0));
      m.ledgerDebit = round2(m.ledgerDebit + (Number(line.debit) || 0));
    }
  }
  for (const row of moduleLedgerRows) {
    const voucherId = (row[6] || "").trim();
    const head = (row[1] || "").trim();
    if (!voucherId || !head.toLowerCase().endsWith("(creditor)")) continue;
    if (purchaseVoucherIds.size > 0 && !purchaseVoucherIds.has(voucherId) && !/^(JV|PY|RV)-/.test(voucherId)) continue;
    const supplier = head.slice(0, -"(creditor)".length).trim();
    if (!supplier) continue;
    const m = get(supplier);
    withModuleRows.add(key(supplier));
    m.moduleLedgerNet = round2(m.moduleLedgerNet + parseMoney(row[3]) - parseMoney(row[2]));
  }
  for (const [k, m] of bySupplier) {
    m.billOutstanding = round2(m.billPayable - m.billPaid);
    m.ledgerNet = round2(m.ledgerCredit - m.ledgerDebit);
    m.difference = round2(m.ledgerNet - m.billOutstanding);
    m.matched = Math.abs(m.difference) <= 0.005;
    m.moduleLedgerDifference = round2(m.moduleLedgerNet - m.ledgerNet);
    m.moduleLedgerMatched = !withModuleRows.has(k) || Math.abs(m.moduleLedgerDifference) <= 0.005;
  }
  return [...bySupplier.values()].sort((a, b) => a.supplier.localeCompare(b.supplier));
}

export interface JournalVerification {
  entries: number;
  totalDebit: number;
  totalCredit: number;
  balanced: boolean;
  unbalanced: { id: string; description: string; difference: number }[];
}

export function verifyJournalBalance(journal: JournalEntry[]): JournalVerification {
  let totalDebit = 0;
  let totalCredit = 0;
  const unbalanced: JournalVerification["unbalanced"] = [];
  for (const entry of journal as unknown[]) {
    const row = entry && typeof entry === "object" ? entry as Partial<JournalEntry> : {};
    const lines = Array.isArray(row.lines) ? row.lines : [];
    for (const line of lines as unknown[]) {
      if (!line || typeof line !== "object") continue;
      const item = line as { debit?: unknown; credit?: unknown };
      if (typeof item.debit === "number" && Number.isFinite(item.debit)) totalDebit = round2(totalDebit + item.debit);
      if (typeof item.credit === "number" && Number.isFinite(item.credit)) totalCredit = round2(totalCredit + item.credit);
    }
    const check = validateJournalLines(lines as JournalLine[]);
    if (!check.ok) unbalanced.push({ id: typeof row.id === "string" ? row.id : "UNKNOWN", description: typeof row.description === "string" ? row.description : "", difference: round2(check.difference || 0) });
  }
  return { entries: journal.length, totalDebit, totalCredit, balanced: unbalanced.length === 0 && Math.abs(totalDebit - totalCredit) <= 0.005, unbalanced };
}

export interface ReconciliationException {
  supplier: string;
  purchaseId: string;
  issue: string;
}

export function buildReconciliationExceptions(
  rows: ReconciliationRow[],
  matches: SupplierLedgerMatch[],
  verification: JournalVerification,
): ReconciliationException[] {
  const out: ReconciliationException[] = [];
  for (const r of rows) {
    for (const w of r.warnings) out.push({ supplier: r.supplier, purchaseId: r.purchaseId, issue: w });
  }
  for (const m of matches) {
    if (!m.matched) {
      out.push({ supplier: m.supplier, purchaseId: "—", issue: `Supplier payable vs ledger mismatch (₹${moneyText(m.difference)})` });
    }
    if (!m.moduleLedgerMatched) {
      out.push({ supplier: m.supplier, purchaseId: "—", issue: `Module ledger vs journal mismatch (₹${moneyText(m.moduleLedgerDifference)})` });
    }
  }
  for (const u of verification.unbalanced) {
    out.push({ supplier: "—", purchaseId: "—", issue: `Unbalanced journal entry ${u.id}` });
  }
  return out;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function moneyText(n: number): string {
  return Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
