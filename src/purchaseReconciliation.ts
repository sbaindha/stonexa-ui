import { calculateAdvanceBalances } from "./advanceAdjustments";
import { validateJournalLines, type JournalEntry } from "./erpTransactions";
import { billStatutoryAmounts, draftBills, type GstTreatment } from "./phase2Purchase";

export type ReconciliationPayment = { amount?: string | number; isAdvance?: boolean; accountingVoucherId?: string };
export type ReconciliationAdvanceAdjustment = { amount?: string | number; reversedAt?: string };
export type ReconciliationDraft = {
  id?: string;
  date?: string;
  supplier?: string;
  status?: string;
  supplierBill?: {
    invoiceNo?: string;
    accountingVoucherId?: string;
    transporterVoucherId?: string;
    tdsVoucherId?: string;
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
  purchaseReturns?: Array<{ amount?: string | number; accountingVoucherId?: string }>;
  supplierNotes?: Array<{ kind?: string; amount?: string | number; billId?: string; accountingVoucherId?: string }>;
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
  /** Active supplier-side journal voucher source IDs stored on the purchase draft. */
  journalSourceIds?: string[];
  /** Active transporter-side journal voucher source IDs stored on the purchase draft. */
  transporterJournalSourceIds?: string[];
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
    const advance = calculateAdvanceBalances(supplierPayments, d.advanceAdjustments || [], supplierPayable, nonAdvancePaid);
    const advanceReceived = advance.received;
    const advanceAdjusted = advance.adjusted;
    // Legacy frontend accounting already books supplier advances as supplier payments; keep payable consistent with that ledger model.
    const supplierPaid = sumPayments(d.payments);
    const transporterPaid = sumPayments(d.transporterPayments);
    const supplierOutstanding = supplierPayable - supplierPaid;
    const transporterOutstanding = transporterPayable - transporterPaid;
    const supplier = d.supplier?.trim() || "Unknown supplier";
    const invoiceNo = bills.map(item => item.bill.invoiceNo?.trim()).filter(Boolean).join(", ");
    const transporterBillNo = bills.map(item => item.bill.transporterBillNo?.trim()).filter(Boolean).join(", ");
    const transporter = bills.map(item => item.bill.transporterName?.trim()).filter(Boolean).join(", ");
    const journalSourceIds = [
      ...bills.flatMap(item => [item.bill.accountingVoucherId, item.bill.tdsVoucherId]),
      ...(d.payments || []).map(payment => payment.accountingVoucherId),
      ...(d.purchaseReturns || []).map(item => item.accountingVoucherId),
      ...(d.supplierNotes || []).map(item => item.accountingVoucherId),
    ].filter((id): id is string => typeof id === "string" && id.trim() !== "");
    const transporterJournalSourceIds = [
      ...bills.map(item => item.bill.transporterVoucherId),
      ...(d.transporterPayments || []).map(payment => payment.accountingVoucherId),
    ].filter((id): id is string => typeof id === "string" && id.trim() !== "");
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
      advanceReceived, advanceAdjusted, advanceAvailable: advance.available, advanceAdjustableNow: advance.adjustableNow,
      gstAmount: round(bills.reduce((sum, item) => sum + item.amounts.gst, 0)),
      itcAmount: itc, tdsAmount: tds, returnsAmount: round(returnsAmount),
      debitNotesAmount: round(debitNotes), creditNotesAmount: round(creditNotes),
      transporter: transporter || (separateFreight ? "Unmapped transporter" : "—"), transporterBillNo,
      transporterPayable, transporterPaid, transporterOutstanding, warnings, journalSourceIds, transporterJournalSourceIds,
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
    const balances = calculateAdvanceBalances(d.payments || [], d.advanceAdjustments || []);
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
export type GeneralPurchaseMatchRow = { supplier: string; billCredits: number; reversalDebits: number; reversalCredits: number; purchaseReturnDebits: number; paymentDebits: number; advanceAdjustments: number; netPayable: number };

export function buildSupplierLedgerMatches(rows: ReconciliationRow[], journal: JournalEntry[], moduleLedgerRows: string[][] = [], generalPurchaseRows: GeneralPurchaseMatchRow[] = []): SupplierLedgerMatch[] {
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
  // General Purchase is journal-backed and is not represented in Block Purchase draft rows.
  for (const r of generalPurchaseRows) {
    const m = get(r.supplier);
    m.billPayable = round2(m.billPayable + r.billCredits + r.reversalCredits);
    m.billPaid = round2(m.billPaid + r.reversalDebits + r.purchaseReturnDebits + r.paymentDebits + r.advanceAdjustments);
  }
  const purchaseVoucherIds = new Set<string>();
  const withModuleRows = new Set<string>();
  for (const entry of journal) {
    const sourceModule = String(entry.sourceModule || "").toLowerCase();
    if (sourceModule !== "blockpurchase" && sourceModule !== "purchase" && !/purchase|transporter/i.test(entry.description || "")) continue;
    if (entry.sourceId) purchaseVoucherIds.add(entry.sourceId);
    if (entry.id) purchaseVoucherIds.add(entry.id);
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
    if (purchaseVoucherIds.size > 0 && !purchaseVoucherIds.has(voucherId)) continue;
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
  integrityIssues: { id: string; description: string; issue: string }[];
}

export function verifyJournalBalance(journal: JournalEntry[]): JournalVerification {
  let totalDebit = 0;
  let totalCredit = 0;
  const unbalanced: JournalVerification["unbalanced"] = [];
  const integrityIssues: JournalVerification["integrityIssues"] = [];
  const ids = new Set<string>();
  const sourceTypes = new Set<string>();
  const reversalTargets = new Set<string>();
  const documentNumbers = new Set<string>();
  const knownIds = new Set(journal.map(entry => entry.id));
  for (const entry of journal) {
    for (const line of entry.lines || []) {
      totalDebit = round2(totalDebit + (Number(line.debit) || 0));
      totalCredit = round2(totalCredit + (Number(line.credit) || 0));
    }
    const check = validateJournalLines(entry.lines || []);
    if (!check.ok) unbalanced.push({ id: entry.id, description: entry.description || "", difference: round2(check.difference || 0) });
    if (!entry.id || ids.has(entry.id)) integrityIssues.push({ id: entry.id || "—", description: entry.description || "", issue: "Duplicate or missing journal entry ID" });
    ids.add(entry.id);
    const documentNo = String(entry.documentNo || "").trim();
    if (documentNo && documentNumbers.has(documentNo)) integrityIssues.push({ id: entry.id, description: entry.description || "", issue: `Duplicate document number: ${documentNo}` });
    if (documentNo) documentNumbers.add(documentNo);
    if (entry.type !== "REVERSAL") {
      const sourceKey = `${entry.sourceModule}::${entry.sourceId}::${entry.type}`;
      if (!entry.sourceId || sourceTypes.has(sourceKey)) integrityIssues.push({ id: entry.id, description: entry.description || "", issue: "Duplicate or missing source posting reference" });
      sourceTypes.add(sourceKey);
    } else {
      if (!entry.reverses || !knownIds.has(entry.reverses)) integrityIssues.push({ id: entry.id, description: entry.description || "", issue: "Reversal is missing its original journal entry" });
      if (entry.reverses && reversalTargets.has(entry.reverses)) integrityIssues.push({ id: entry.id, description: entry.description || "", issue: "Original journal entry has multiple reversals" });
      if (entry.reverses) reversalTargets.add(entry.reverses);
    }
  }
  return { entries: journal.length, totalDebit, totalCredit, balanced: unbalanced.length === 0 && integrityIssues.length === 0 && Math.abs(totalDebit - totalCredit) <= 0.005, unbalanced, integrityIssues };
}

export function auditPurchaseJournalCrossReferences(rows: ReconciliationRow[], journal: JournalEntry[]): ReconciliationException[] {
  const issues: ReconciliationException[] = [];
  const purchaseRows = rows.filter(row => row.purchaseId && row.purchaseId !== "—");
  const purchaseEntries = journal.filter(entry => ["purchase", "blockpurchase", "block-purchase"].includes(String(entry.sourceModule || "").toLowerCase()));
  const entriesBySource = new Map<string, JournalEntry[]>();
  const allEntriesBySource = new Map<string, JournalEntry[]>();
  for (const entry of journal) {
    const source = String(entry.sourceId || "").trim();
    if (source) allEntriesBySource.set(source, [...(allEntriesBySource.get(source) || []), entry]);
  }
  for (const entry of purchaseEntries) {
    const source = String(entry.sourceId || "").trim();
    if (!source) { issues.push({ supplier: "—", purchaseId: entry.id, issue: "Purchase journal entry has no source purchase reference" }); continue; }
    entriesBySource.set(source, [...(entriesBySource.get(source) || []), entry]);
  }
  const payableFor = (entries: JournalEntry[]) => round2(entries.reduce((sum, entry) => sum + (entry.lines || []).reduce((lineSum, line) => /^accounts payable - /i.test(line.account.trim()) ? lineSum + (Number(line.credit) || 0) - (Number(line.debit) || 0) : lineSum, 0), 0));
  for (const row of purchaseRows) {
    const linked = row.journalSourceIds !== undefined
      ? [...new Set(row.journalSourceIds)].flatMap(source => allEntriesBySource.get(source) || [])
      : entriesBySource.get(row.purchaseId) || [];
    if (!linked.length) { issues.push({ supplier: row.supplier, purchaseId: row.purchaseId, issue: "Missing purchase journal posting or source reference" }); }
    else {
      const payable = payableFor(linked);
      const expected = round2(row.supplierPayable - row.supplierPaid);
      if (Math.abs(round2(payable) - expected) > 0.005) issues.push({ supplier: row.supplier, purchaseId: row.purchaseId, issue: `Purchase journal payable mismatch (journal ₹${moneyText(round2(payable))}, expected outstanding ₹${moneyText(expected)})` });
    }
    if (row.transporterJournalSourceIds !== undefined && (row.transporterPayable > 0.005 || row.transporterPaid > 0.005)) {
      const transporterEntries = [...new Set(row.transporterJournalSourceIds)].flatMap(source => allEntriesBySource.get(source) || []);
      if (!transporterEntries.length) {
        issues.push({ supplier: row.transporter, purchaseId: row.purchaseId, issue: "Missing transporter journal posting or source reference" });
      } else {
        const payable = payableFor(transporterEntries);
        const expected = round2(row.transporterPayable - row.transporterPaid);
        if (Math.abs(payable - expected) > 0.005) issues.push({ supplier: row.transporter, purchaseId: row.purchaseId, issue: `Transporter journal payable mismatch (journal ₹${moneyText(payable)}, expected outstanding ₹${moneyText(expected)})` });
      }
    }
  }
  return issues;
}


export type DuplicatePurchaseReference = { id: string; supplier: string; invoiceNo: string; module: "Block Purchase" | "General Purchase" };

/** Finds duplicate supplier invoice references across both purchase registers and checks purchase journal supplier mapping. */
export function auditDuplicatePurchaseAndSupplierMappings(
  blockRows: ReconciliationRow[],
  generalRows: DuplicatePurchaseReference[],
  journal: JournalEntry[],
): ReconciliationException[] {
  const issues: ReconciliationException[] = [];
  const references: DuplicatePurchaseReference[] = [
    ...blockRows.filter(row => row.invoiceNo.trim()).map(row => ({ id: row.purchaseId, supplier: row.supplier, invoiceNo: row.invoiceNo, module: "Block Purchase" as const })),
    ...generalRows.filter(row => row.invoiceNo.trim()),
  ];
  const grouped = new Map<string, DuplicatePurchaseReference[]>();
  for (const row of references) {
    const k = `${key(row.supplier)}::${key(row.invoiceNo)}`;
    grouped.set(k, [...(grouped.get(k) || []), row]);
  }
  for (const matches of grouped.values()) {
    if (matches.length < 2) continue;
    for (const row of matches) {
      issues.push({ supplier: row.supplier, purchaseId: row.id, issue: `Duplicate supplier invoice across purchase records (${row.module}: ${row.invoiceNo})` });
    }
  }

  const blockById = new Map(blockRows.map(row => [row.purchaseId, row]));
  const blockVoucherMappings = new Map<string, { purchaseId: string; expectedSupplier: string }>();
  for (const row of blockRows) {
    for (const sourceId of row.journalSourceIds || []) blockVoucherMappings.set(sourceId, { purchaseId: row.purchaseId, expectedSupplier: row.supplier });
    if (row.transporter && row.transporter !== "—") {
      for (const sourceId of row.transporterJournalSourceIds || []) blockVoucherMappings.set(sourceId, { purchaseId: row.purchaseId, expectedSupplier: row.transporter });
    }
  }
  const generalById = new Map(generalRows.map(row => [row.id, row]));
  for (const entry of journal) {
    const module = String(entry.sourceModule || "").toLowerCase();
    const explicitBlockMapping = blockVoucherMappings.get(String(entry.sourceId || ""));
    const mapping = module === "general-purchase"
      ? (() => {
          const match = String(entry.sourceId || "").match(/^GENERAL-PURCHASE(?:-RETURN|-PAYMENT|-ADVANCE-ALLOCATION)?:([^:]+)/);
          const purchaseId = match?.[1] || "";
          return { purchaseId, expectedSupplier: generalById.get(purchaseId)?.supplier || "" };
        })()
      : explicitBlockMapping || (["purchase", "blockpurchase", "block-purchase"].includes(module)
        ? (() => {
            const purchaseId = String(entry.sourceId || "");
            return { purchaseId, expectedSupplier: blockById.get(purchaseId)?.supplier || "" };
          })()
        : null);
    if (!mapping) continue;
    const { purchaseId, expectedSupplier } = mapping;
    if (!expectedSupplier) continue;
    const payableLines = (entry.lines || []).filter(line => /^accounts payable - /i.test(line.account.trim()));
    for (const line of payableLines) {
      const postedSupplier = line.account.trim().replace(/^accounts payable - /i, "").trim();
      if (key(postedSupplier) !== key(expectedSupplier)) {
        issues.push({ supplier: expectedSupplier, purchaseId, issue: `Supplier account mapping mismatch: journal uses "${postedSupplier}"` });
      }
    }
  }
  return issues;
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
  crossReferenceIssues: ReconciliationException[] = [],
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
  for (const issue of verification.integrityIssues) {
    out.push({ supplier: "—", purchaseId: "—", issue: `${issue.issue}: ${issue.id}` });
  }
  out.push(...crossReferenceIssues);
  return out;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function moneyText(n: number): string {
  return Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
