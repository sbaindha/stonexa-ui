import { allocateTripLandedCost, truckWeighment } from "./blockPurchaseCalculations";
import { hasDuplicateIds, isValidDateOnly } from "./blockPurchaseIntegrity";
import { isFutureDate } from "./validation";

export type GstTreatment = "taxable" | "exempt" | "zero_rated" | "composition";
export type StatutoryDefaults = { gstTreatment?: GstTreatment; itcEligible?: boolean; tdsRate?: string | number; tdsSection?: string };
export type Phase2Bill = {
  invoiceNo?: string; billDate?: string; taxableAmount?: string | number; gstRate?: string | number;
  freightMode?: string; freight?: string | number;
  loadingExpense?: string | number; royalty?: string | number; otherExpense?: string | number;
  discount?: string | number; roundOff?: string | number; ownTruckFreight?: string | number; gstInclusive?: boolean;
  transporterName?: string; transporterBillNo?: string; notes?: string; savedAt?: string;
  ewayBillNo?: string; accountingVoucherId?: string; transporterVoucherId?: string; tdsVoucherId?: string; ownTruckFreightVoucherId?: string;
  voucherSignature?: string;
  gstMode?: "rate" | "manual"; gstAmount?: string | number;
} & StatutoryDefaults;
export type PurchaseTrip = {
  id: string; date: string; vehicleNo: string; blockIds: string[];
  grossWeightTon?: string | number; tareWeightTon?: string | number;
  freight?: string | number; royalty?: string | number; loadingExpense?: string | number; otherExpense?: string | number;
  notes?: string;
};
export type PurchaseReturn = { id: string; date: string; blockId: string; weightTon: string | number; amount: string | number; reason: string; notes?: string; createdAt?: string; accountingVoucherId?: string; inventoryMovementId?: string };

/** Structural and numeric guard used when loading persisted purchase-return rows. */
export function isValidStoredPurchaseReturn(value: unknown): value is PurchaseReturn {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Partial<PurchaseReturn>;
  const weight = Number(row.weightTon);
  const amount = Number(row.amount);
  const optionalString = (v: unknown) => v === undefined || typeof v === "string";
  return typeof row.id === "string" && row.id.trim() !== ""
    && typeof row.date === "string" && isValidDateOnly(row.date) && !isFutureDate(row.date)
    && typeof row.blockId === "string" && row.blockId.trim() !== ""
    && Number.isFinite(weight) && weight > 0
    && Number.isFinite(amount) && amount > 0
    && typeof row.reason === "string" && row.reason.trim() !== ""
    && optionalString(row.notes) && optionalString(row.createdAt)
    && optionalString(row.accountingVoucherId) && optionalString(row.inventoryMovementId);
}
export type SupplierAdjustmentNote = { id: string; kind: "DEBIT" | "CREDIT"; number: string; date: string; billId?: string; amount: string | number; reason: string; notes?: string; createdAt?: string; accountingVoucherId?: string };
export type Phase2PurchaseDraft = {
  id?: string; date?: string; supplier?: string; rate?: string | number; status?: string;
  blocks?: Array<{ id: string; weightTon?: string | number; permanentBlockId?: string; supplierMark?: string }>;
  vehicleNo?: string; grossWeightTon?: string | number; tareWeightTon?: string | number;
  supplierBill?: Phase2Bill; supplierBills?: Array<Phase2Bill | undefined>;
  trips?: Array<Partial<PurchaseTrip>>;
  purchaseReturns?: Array<{ id?: string; date?: string; blockId?: string; weightTon?: string | number; amount?: string | number; reason?: string; notes?: string; createdAt?: string; accountingVoucherId?: string }>;
  supplierNotes?: Array<{ id?: string; kind?: string; number?: string; date?: string; billId?: string; amount?: string | number; reason?: string; notes?: string; createdAt?: string; accountingVoucherId?: string }>;
  payments?: Array<{ amount?: string | number; isAdvance?: boolean }>;
  advanceAdjustments?: Array<{ amount?: string | number; reversedAt?: string; accountingVoucherId?: string }>;
  transporterPayments?: Array<{ amount?: string | number }>;
};

export const DEFAULT_STATUTORY: Required<StatutoryDefaults> = { gstTreatment: "taxable", itcEligible: true, tdsRate: 0, tdsSection: "" };
const TREATMENTS: GstTreatment[] = ["taxable", "exempt", "zero_rated", "composition"];
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const money = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) && n > 0 ? round2(n) : 0; };
const rate = (v: unknown, fallback = 0) => { const n = Number(v ?? fallback); return Number.isFinite(n) && n >= 0 && n <= 100 ? n : 0; };
const validDate = (v: unknown): v is string => typeof v === "string" && isValidDateOnly(v) && !isFutureDate(v);
const key = (v: string) => v.trim().toLocaleLowerCase().replace(/\s+/g, " ");

/** Legacy single supplierBill and multi-bill supplierBills both resolve to one bill list. */
export function draftBills(draft: Phase2PurchaseDraft): Phase2Bill[] {
  const bills = (draft.supplierBills || []).filter((b): b is Phase2Bill => !!b);
  return bills.length ? bills : draft.supplierBill ? [draft.supplierBill] : [];
}

export type Phase2BillVoucherField = "accountingVoucherId" | "transporterVoucherId" | "tdsVoucherId" | "ownTruckFreightVoucherId" | "voucherSignature";

/** Updates voucher references on both the legacy single-bill field and the multi-bill collection. */
export function setDraftBillVoucherReference(
  draft: Phase2PurchaseDraft,
  invoiceNo: string,
  field: Phase2BillVoucherField,
  voucherId: string,
): Phase2PurchaseDraft {
  const target = key(invoiceNo);
  const update = (bill: Phase2Bill): Phase2Bill => key(bill.invoiceNo || "") === target ? { ...bill, [field]: voucherId } : bill;
  const supplierBills = draft.supplierBills?.map(bill => bill ? update(bill) : bill);
  const supplierBill = supplierBills?.length ? { ...supplierBills[0] } : draft.supplierBill ? update(draft.supplierBill) : draft.supplierBill;
  return { ...draft, ...(supplierBills !== undefined ? { supplierBills } : {}), ...(supplierBill ? { supplierBill } : {}) };
}

/** Clears all posted voucher links from a bill in both legacy and multi-bill storage. */
export function clearDraftBillVoucherReferences(draft: Phase2PurchaseDraft, invoiceNo: string): Phase2PurchaseDraft {
  const target = key(invoiceNo);
  const clear = (bill: Phase2Bill): Phase2Bill => {
    if (key(bill.invoiceNo || "") !== target) return bill;
    const next = { ...bill };
    delete next.accountingVoucherId;
    delete next.transporterVoucherId;
    delete next.tdsVoucherId;
    delete next.ownTruckFreightVoucherId;
    delete next.voucherSignature;
    return next;
  };
  const supplierBills = draft.supplierBills?.map(bill => bill ? clear(bill) : bill);
  const supplierBill = supplierBills?.length ? { ...supplierBills[0] } : draft.supplierBill ? clear(draft.supplierBill) : draft.supplierBill;
  return { ...draft, ...(supplierBills !== undefined ? { supplierBills } : {}), ...(supplierBill ? { supplierBill } : {}) };
}

/** GST applies only to taxable treatment; ITC follows eligibility; TDS is on the taxable base, excluding GST. */
export function billStatutoryAmounts(bill: Phase2Bill, defaults: StatutoryDefaults = DEFAULT_STATUTORY) {
  const treatment = bill.gstTreatment ?? defaults.gstTreatment ?? "taxable";
  const taxable = money(bill.taxableAmount);
  const discount = money(bill.discount);
  const roundOffRaw = Number(bill.roundOff ?? 0);
  const roundOff = Number.isFinite(roundOffRaw) ? round2(roundOffRaw) : 0;
  const effectiveGstRate = treatment === "taxable" ? rate(bill.gstRate) : 0;
  const gstMode = bill.gstMode === "manual" ? "manual" : "rate";
  const manualGst = Number(bill.gstAmount ?? 0);
  const manualGstValid = Number.isFinite(manualGst) && manualGst >= 0;
  const inclusive = !!bill.gstInclusive && treatment === "taxable" &&
    (gstMode === "manual" ? manualGstValid && manualGst > 0 : effectiveGstRate > 0);
  const grossAmount = Math.max(0, round2(taxable - discount));
  const taxableAfterDiscount = inclusive
    ? gstMode === "manual" && manualGstValid
      ? round2(Math.max(0, grossAmount - manualGst))
      : round2(grossAmount / (1 + effectiveGstRate / 100))
    : grossAmount;
  const gst = treatment !== "taxable" ? 0 : gstMode === "manual"
    ? (manualGstValid ? round2(manualGst) : 0)
    : inclusive ? round2(grossAmount - taxableAfterDiscount) : round2(taxableAfterDiscount * effectiveGstRate / 100);
  const itcEligible = (bill.itcEligible ?? defaults.itcEligible ?? treatment === "taxable") && treatment === "taxable";
  const itc = itcEligible ? gst : 0;
  const tdsRate = rate(bill.tdsRate ?? defaults.tdsRate);
  const tds = round2(taxableAfterDiscount * tdsRate / 100);
  const validFreightMode = bill.freightMode === undefined || bill.freightMode === "purchase_bill" || bill.freightMode === "transporter_bill";
  const separateFreight = validFreightMode && bill.freightMode === "transporter_bill";
  const freight = validFreightMode ? money(bill.freight) : 0;
  const expenses = round2((separateFreight ? 0 : freight) + money(bill.loadingExpense) + money(bill.royalty) + money(bill.otherExpense));
  const invoiceTotal = round2(taxableAfterDiscount + gst + roundOff);
  const grossPayable = round2(invoiceTotal + expenses);
  return {
    taxable, taxableAfterDiscount, discount, roundOff, treatment, effectiveGstRate, gstMode, gst, itcEligible, itc, tdsRate, tds,
    tdsSection: (bill.tdsSection || defaults.tdsSection || "").trim(),
    invoiceTotal, expenses, grossPayable,
    supplierPayable: Math.max(0, round2(grossPayable - tds)),
    transporterPayable: separateFreight ? freight : 0,
  };
}

/** Allocates each trip's shared expenses by TON and checks truck weighment against assigned blocks. */
export function tripAllocations(draft: Phase2PurchaseDraft) {
  const blocks = draft.blocks || [];
  const byId = new Map(blocks.map(block => [block.id, block]));
  const assignedAcrossTrips = new Set<string>();
  const warnings: string[] = [];
  const trips = (draft.trips || []).map(trip => {
    const blockIds = trip.blockIds || [];
    const withinTrip = new Set<string>();
    const assigned: typeof blocks = [];
    for (const id of blockIds) {
      if (!byId.has(id)) {
        warnings.push(`Unknown block assignment in trip ${trip.id}: ${id}`);
        continue;
      }
      if (withinTrip.has(id) || assignedAcrossTrips.has(id)) {
        warnings.push(`Duplicate block assignment in trip ${trip.id}`);
        continue;
      }
      withinTrip.add(id);
      assignedAcrossTrips.add(id);
      const block = byId.get(id);
      if (block) assigned.push(block);
    }
    const gross = money(trip.grossWeightTon);
    const tare = money(trip.tareWeightTon);
    const allocatedTon = round2(assigned.reduce((sum, block) => sum + money(block.weightTon), 0));
    const weighment = gross > 0 || tare > 0 ? truckWeighment(gross, tare, allocatedTon) : null;
    if (weighment && !weighment.valid) warnings.push(`Trip ${trip.id} weighment does not match assigned blocks`);
    const sharedExpense = round2(money(trip.freight) + money(trip.royalty) + money(trip.loadingExpense) + money(trip.otherExpense));
    const allocation = allocateTripLandedCost(assigned.map(block => ({ id: block.id, weightTon: money(block.weightTon), purchaseValue: round2(money(block.weightTon) * money(draft.rate)) })), sharedExpense);
    return { id: trip.id, date: trip.date, vehicleNo: trip.vehicleNo, weightTon: allocatedTon, netTon: weighment?.netTon ?? 0, weighmentValid: weighment?.valid ?? true, sharedExpense, rows: allocation.rows };
  });
  const unassigned = blocks.filter(block => !assignedAcrossTrips.has(block.id));
  if ((draft.trips || []).length && unassigned.length) warnings.push(`Some blocks are not assigned to a trip: ${unassigned.map(block => block.id).join(", ")}`);
  return { trips, sharedExpense: round2(trips.reduce((sum, t) => sum + t.sharedExpense, 0)), warnings };
}

export function validatePhase2(draft: Phase2PurchaseDraft, allDrafts: Phase2PurchaseDraft[] = []): string[] {
  const warnings: string[] = [];
  const bills = draftBills(draft);
  const supplier = key(draft.supplier || "Unknown supplier");
  const invoiceSeen = new Set<string>();
  for (const bill of bills) {
    const label = bill.invoiceNo?.trim() || "Unnumbered bill";
    if (!bill.invoiceNo?.trim()) warnings.push("Missing supplier invoice number");
    if (!validDate(bill.billDate)) warnings.push(`Invalid bill date: ${label}`);
    if (money(bill.taxableAmount) <= 0) warnings.push(`Invalid taxable amount: ${label}`);
    if (money(bill.taxableAmount) > 100000000) warnings.push(`Taxable amount too large: ${label}`);
    if (money(bill.discount) > money(bill.taxableAmount)) warnings.push(`Discount exceeds taxable amount: ${label}`);
    if (validDate(bill.billDate) && draft.date && bill.billDate < draft.date) warnings.push(`Bill date before purchase date: ${label}`);
    if (bill.gstTreatment !== undefined && !TREATMENTS.includes(bill.gstTreatment)) warnings.push(`Invalid GST treatment: ${label}`);
    if (bill.tdsRate !== undefined && Number(bill.tdsRate) > 100) warnings.push(`Invalid TDS rate: ${label}`);
    if (bill.gstRate !== undefined && Number(bill.gstRate) > 100) warnings.push(`Invalid GST rate: ${label}`);
    if (bill.gstMode === "manual" && (!Number.isFinite(Number(bill.gstAmount)) || Number(bill.gstAmount) < 0 || Number(bill.gstAmount) > 100000000)) warnings.push(`Invalid manual GST amount: ${label}`);
    if (bill.gstMode === "manual" && bill.gstInclusive && Number.isFinite(Number(bill.gstAmount)) && Number(bill.gstAmount) > Math.max(0, money(bill.taxableAmount) - money(bill.discount)) + 0.005) warnings.push(`Manual GST exceeds GST-inclusive invoice amount: ${label}`);
    const invoiceKey = `${supplier}::${key(bill.invoiceNo || "")}`;
    if (invoiceSeen.has(invoiceKey)) warnings.push(`Duplicate supplier invoice in this purchase: ${label}`);
    invoiceSeen.add(invoiceKey);
    if (invoiceKey !== `${supplier}::`) {
      const others = allDrafts.filter(item => item !== draft && item.id !== draft.id && key(item.supplier || "Unknown supplier") === supplier && draftBills(item).some(b => key(b.invoiceNo || "") === key(bill.invoiceNo || "")));
      if (others.length) warnings.push(`Duplicate supplier invoice: ${label}`);
    }
  }
  const trips = draft.trips || [];
  if (hasDuplicateIds(trips.map(t => t.id || ""))) warnings.push("Duplicate trip ID");
  for (const trip of trips) {
    if (!validDate(trip.date)) warnings.push(`Invalid trip date: ${trip.id}`);
    if (validDate(trip.date) && draft.date && trip.date < draft.date) warnings.push(`Trip date before purchase date: ${trip.id}`);
    if (!trip.vehicleNo?.trim()) warnings.push(`Missing vehicle number: ${trip.id}`);
  }
  warnings.push(...tripAllocations(draft).warnings);
  const blocks = draft.blocks || [];
  if (hasDuplicateIds(blocks.map(block => typeof block?.id === "string" ? block.id : ""))) {
    warnings.push("Duplicate or missing block ID");
  }
  for (const block of blocks) {
    const weight = Number(block.weightTon);
    if (!Number.isFinite(weight) || weight <= 0) warnings.push(`Invalid block weight: ${block.id || "unknown"}`);
  }
  const returns = draft.purchaseReturns || [];
  if (hasDuplicateIds(returns.map(ret => ret.id || ""))) warnings.push("Duplicate or missing purchase return ID");
  const returnedTon = new Map<string, number>();
  const returnedAmount = new Map<string, number>();
  for (const ret of returns) {
    if (!validDate(ret.date)) warnings.push(`Invalid return date: ${ret.id}`);
    if (validDate(ret.date) && draft.date && ret.date < draft.date) warnings.push(`Return date before purchase date: ${ret.id}`);
    if (!ret.reason?.trim()) warnings.push(`Missing return reason: ${ret.id}`);
    const returnWeight = Number(ret.weightTon);
    const returnAmount = Number(ret.amount);
    const validWeight = Number.isFinite(returnWeight) && returnWeight > 0;
    const validAmount = Number.isFinite(returnAmount) && returnAmount > 0;
    if (!validWeight) warnings.push(`Invalid return weight: ${ret.id}`);
    if (!validAmount) warnings.push(`Invalid return amount: ${ret.id}`);
    const purchased = money(blocks.find(b => b.id === ret.blockId)?.weightTon);
    if (!ret.blockId || purchased <= 0) warnings.push(`Unknown block for return: ${ret.blockId || ""}`);
    else if (validWeight && validAmount) {
      returnedTon.set(ret.blockId, round2((returnedTon.get(ret.blockId) || 0) + returnWeight));
      returnedAmount.set(ret.blockId, round2((returnedAmount.get(ret.blockId) || 0) + returnAmount));
    }
  }
  for (const [blockId, ton] of returnedTon) {
    const purchased = money(blocks.find(b => b.id === blockId)?.weightTon);
    if (ton > purchased + 0.001) warnings.push(`Return weight exceeds purchased weight for block ${blockId}`);
    const rate = money(draft.rate);
    if (rate > 0 && (returnedAmount.get(blockId) || 0) > purchased * rate + 0.005) warnings.push(`Return amount exceeds block value: ${blockId}`);
  }
  const noteKeys = new Set<string>();
  const creditByTarget = new Map<string, number>();
  const grossBills = bills.map(bill => ({ invoiceNo: bill.invoiceNo, ...billStatutoryAmounts(bill) }));
  for (const note of draft.supplierNotes || []) {
    const label = note.number?.trim() || note.id;
    if (note.kind !== "DEBIT" && note.kind !== "CREDIT") warnings.push(`Invalid note kind: ${label}`);
    if (!validDate(note.date)) warnings.push(`Invalid note date: ${label}`);
    if (validDate(note.date) && draft.date && note.date < draft.date) warnings.push(`Note date before purchase date: ${label}`);
    if (!note.reason?.trim()) warnings.push(`Missing note reason: ${label}`);
    if (money(note.amount) <= 0) warnings.push(`Invalid note amount: ${label}`);
    const noteKey = `${supplier}::${note.kind}::${key(note.number || "")}`;
    if (noteKeys.has(noteKey)) warnings.push(`Duplicate debit/credit note in this purchase: ${label}`);
    noteKeys.add(noteKey);
    const otherDrafts = allDrafts.filter(item => item !== draft && item.id !== draft.id && key(item.supplier || "Unknown supplier") === supplier);
    if (note.number?.trim() && (otherDrafts.some(item => (item.supplierNotes || []).some(n => n.kind === note.kind && key(n.number || "") === key(note.number || ""))))) warnings.push(`Duplicate debit/credit note: ${label}`);
    if (note.kind === "CREDIT") {
      const targetBillId = note.billId;
      const target = targetBillId ? grossBills.filter(b => key(b.invoiceNo || "") === key(targetBillId)) : grossBills;
      const capacity = round2(target.reduce((sum, b) => sum + b.grossPayable, 0));
      if (capacity > 0 && money(note.amount) > capacity + 0.005) warnings.push(`Credit note exceeds bill payable: ${label}`);
      const targetKey = targetBillId ? key(targetBillId) : "ALL";
      const running = round2((creditByTarget.get(targetKey) || 0) + money(note.amount));
      creditByTarget.set(targetKey, running);
      if (capacity > 0 && running > capacity + 0.005) warnings.push(`Credit notes exceed bill payable: ${label}`);
    }
  }
  const returnAdjustments = round2(returns.reduce((sum, ret) => sum + (Number.isFinite(Number(ret.amount)) && Number(ret.amount) > 0 ? Number(ret.amount) : 0), 0));
  const creditNoteAdjustments = round2((draft.supplierNotes || []).filter(note => note.kind === "CREDIT").reduce((sum, note) => sum + money(note.amount), 0));
  const totalBillCapacity = round2(grossBills.reduce((sum, bill) => sum + bill.grossPayable, 0));
  if (returnAdjustments + creditNoteAdjustments > totalBillCapacity + 0.005) {
    warnings.push("Purchase returns and credit notes exceed total bill payable");
  }
  return warnings;
}

/** Aggregates multiple supplier bills, statutory GST/ITC/TDS, returns and debit/credit notes into one net payable view. */
export function phase2Summary(draft: Phase2PurchaseDraft, defaults: StatutoryDefaults = DEFAULT_STATUTORY) {
  const bills = draftBills(draft).map(bill => ({ invoiceNo: bill.invoiceNo, billDate: bill.billDate, ...billStatutoryAmounts(bill, defaults) }));
  const sum = (values: number[]) => round2(values.reduce((total, value) => total + value, 0));
  const grossPayable = sum(bills.map(b => b.grossPayable));
  const supplierPayable = sum(bills.map(b => b.supplierPayable));
  const transporterPayable = sum(bills.map(b => b.transporterPayable));
  const tds = sum(bills.map(b => b.tds));
  const itc = sum(bills.map(b => b.itc));
  const gst = sum(bills.map(b => b.gst));
  const purchaseReturns = sum((draft.purchaseReturns || []).map(r => money(r.amount)));
  const creditNotes = sum((draft.supplierNotes || []).filter(n => n.kind === "CREDIT").map(n => money(n.amount)));
  const debitNotes = sum((draft.supplierNotes || []).filter(n => n.kind === "DEBIT").map(n => money(n.amount)));
  const netSupplierPayable = Math.max(0, round2(supplierPayable - purchaseReturns - creditNotes + debitNotes));
  const supplierCashPaid = sum((draft.payments || []).filter(p => !p.isAdvance).map(p => money(p.amount)));
  const supplierAdvancePaid = sum((draft.payments || []).filter(p => p.isAdvance).map(p => money(p.amount)));
  const advanceAdjusted = sum((draft.advanceAdjustments || []).filter(adjustment => !adjustment.reversedAt && !!adjustment.accountingVoucherId).map(adjustment => money(adjustment.amount)));
  const supplierAdvanceAvailable = Math.max(0, round2(supplierAdvancePaid - advanceAdjusted));
  const supplierPaid = round2(supplierCashPaid + advanceAdjusted);
  const supplierNetBalance = round2(supplierPayable - purchaseReturns - creditNotes + debitNotes - supplierPaid);
  const supplierOutstanding = Math.max(0, supplierNetBalance);
  const supplierCredit = Math.max(0, round2(-supplierNetBalance));
  const transporterPaid = sum((draft.transporterPayments || []).map(p => money(p.amount)));
  return {
    bills, grossPayable, supplierPayable, transporterPayable, gst, itc, tds,
    discount: sum(bills.map(b => b.discount)), roundOff: sum(bills.map(b => b.roundOff)),
    ownTruckFreight: sum(draftBills(draft).map(b => money(b.ownTruckFreight))),
    purchaseReturns, creditNotes, debitNotes, netSupplierPayable, supplierPaid, supplierCashPaid, supplierAdvancePaid, advanceAdjusted, supplierAdvanceAvailable, transporterPaid,
    supplierOutstanding, supplierCredit,
    transporterOutstanding: Math.max(0, round2(transporterPayable - transporterPaid)),
    trips: tripAllocations(draft),
    warnings: validatePhase2(draft),
  };
}

export type Phase2VoucherField = "accountingVoucherId" | "transporterVoucherId" | "tdsVoucherId" | "ownTruckFreightVoucherId";
export type Phase2VoucherSpec = {
  kind: "bill" | "transporter" | "tds" | "own-truck-freight" | "return" | "credit-note" | "debit-note";
  voucherField: Phase2VoucherField;
  party: string; description: string; amount: number; date: string; mode: string;
  lines: Array<{ account: string; debit: number; credit: number }>;
};
export type Phase2VoucherAction = Phase2VoucherSpec & { action: "post" | "reverse"; refKey: string; existingVoucherId?: string };

const AP = (party: string) => `Accounts Payable - ${party}`;

/** Voucher specs for one bill: gross JV (ITC split), transporter JV, TDS entry. Descriptions carry the ledger keywords the frontend ledger expects ("payment" only where the entry reduces a creditor). */
export function billVoucherSpecs(bill: Phase2Bill, supplier: string, purchaseId: string): Phase2VoucherSpec[] {
  const a = billStatutoryAmounts(bill);
  const date = bill.billDate && validDate(bill.billDate) ? bill.billDate : "";
  const specs: Phase2VoucherSpec[] = [];
  if (a.grossPayable > 0) {
    const lines: Phase2VoucherSpec["lines"] = [];
    const inventoryCost = round2(a.grossPayable - a.gst);
    const nonRecoverableGst = round2(a.gst - a.itc);
    if (inventoryCost > 0) lines.push({ account: "Inventory / Purchase", debit: inventoryCost, credit: 0 });
    if (a.itc > 0) lines.push({ account: "GST Input Credit", debit: a.itc, credit: 0 });
    if (nonRecoverableGst > 0) lines.push({ account: "Non-recoverable GST Expense", debit: nonRecoverableGst, credit: 0 });
    lines.push({ account: AP(supplier), debit: 0, credit: a.grossPayable });
    specs.push({ kind: "bill", voucherField: "accountingVoucherId", party: supplier, description: `Supplier bill ${bill.invoiceNo || ""} purchase ${purchaseId}`, amount: a.grossPayable, date, mode: "Credit", lines });
  }
  if (a.transporterPayable > 0 && bill.transporterName?.trim()) {
    const transporter = bill.transporterName.trim();
    specs.push({ kind: "transporter", voucherField: "transporterVoucherId", party: transporter, description: `Transporter bill ${bill.transporterBillNo || bill.invoiceNo || ""} purchase ${purchaseId}`, amount: a.transporterPayable, date, mode: "Credit", lines: [{ account: "Inventory / Purchase", debit: a.transporterPayable, credit: 0 }, { account: AP(transporter), debit: 0, credit: a.transporterPayable }] });
  }
  const ownTruckFreight = money(bill.ownTruckFreight);
  if (ownTruckFreight > 0) specs.push({
    kind: "own-truck-freight",
    voucherField: "ownTruckFreightVoucherId",
    party: "Vehicle / Fuel",
    description: `Own truck freight expense reclassification bill ${bill.invoiceNo || ""} purchase ${purchaseId}`,
    amount: ownTruckFreight,
    date,
    mode: "Reclassification",
    lines: [
      { account: "Inventory / Purchase", debit: ownTruckFreight, credit: 0 },
      { account: "Vehicle / Fuel Expense", debit: 0, credit: ownTruckFreight },
    ],
  });
  if (a.tds > 0) specs.push({ kind: "tds", voucherField: "tdsVoucherId", party: supplier, description: `TDS payment deduction bill ${bill.invoiceNo || ""} purchase ${purchaseId}`, amount: a.tds, date, mode: "TDS", lines: [{ account: AP(supplier), debit: a.tds, credit: 0 }, { account: "TDS Payable", debit: 0, credit: a.tds }] });
  return specs;
}

/** Stable fingerprint of the voucher specs a bill should produce; a change means old vouchers must be reversed and reposted. */
export function billVoucherSignature(bill: Phase2Bill, supplier: string, purchaseId: string): string {
  return JSON.stringify(billVoucherSpecs(bill, supplier, purchaseId).map(({ kind, party, description, amount, date, lines }) => [kind, party, description, amount, date, lines]));
}

export function returnVoucherSpec(ret: { id?: string; date?: string; amount?: string | number }, supplier: string, purchaseId: string): Phase2VoucherSpec | null {
  const amount = money(ret.amount);
  if (amount <= 0) return null;
  return { kind: "return", voucherField: "accountingVoucherId", party: supplier, description: `Purchase return ${ret.id || ""} payment adjustment purchase ${purchaseId}`, amount, date: ret.date && validDate(ret.date) ? ret.date : "", mode: "Return", lines: [{ account: AP(supplier), debit: amount, credit: 0 }, { account: "Inventory / Purchase", debit: 0, credit: amount }] };
}

export function noteVoucherSpec(note: { id?: string; kind?: string; number?: string; date?: string; amount?: string | number }, supplier: string, purchaseId: string): Phase2VoucherSpec | null {
  const amount = money(note.amount);
  if (amount <= 0 || (note.kind !== "DEBIT" && note.kind !== "CREDIT")) return null;
  const date = note.date && validDate(note.date) ? note.date : "";
  if (note.kind === "CREDIT") return { kind: "credit-note", voucherField: "accountingVoucherId", party: supplier, description: `Credit note ${note.number || ""} payment adjustment purchase ${purchaseId}`, amount, date, mode: "Credit Note", lines: [{ account: AP(supplier), debit: amount, credit: 0 }, { account: "Inventory / Purchase", debit: 0, credit: amount }] };
  return { kind: "debit-note", voucherField: "accountingVoucherId", party: supplier, description: `Debit note ${note.number || ""} purchase ${purchaseId}`, amount, date, mode: "Debit Note", lines: [{ account: "Inventory / Purchase", debit: amount, credit: 0 }, { account: AP(supplier), debit: 0, credit: amount }] };
}

/** Diffs old vs new Phase-2 records (bills by invoice number, returns/notes by id) into the voucher postings/reversals needed to keep the AP ledger equal to the reconciliation payable. Bills already carrying a voucher id are only backfilled for missing kinds. */
export function planPhase2Vouchers(oldDraft: Phase2PurchaseDraft, nextDraft: Phase2PurchaseDraft): Phase2VoucherAction[] {
  const supplier = (nextDraft.supplier || oldDraft.supplier || "Unknown supplier").trim() || "Unknown supplier";
  const pid = nextDraft.id || oldDraft.id || "";
  const reverses: Phase2VoucherAction[] = [];
  const posts: Phase2VoucherAction[] = [];
  const oldBills = new Map(draftBills(oldDraft).map(b => [key(b.invoiceNo || ""), b]));
  const newBills = draftBills(nextDraft);
  const newBillKeys = new Set(newBills.map(b => key(b.invoiceNo || "")));
  for (const [billKey, bill] of oldBills) {
    if (newBillKeys.has(billKey)) continue;
    for (const spec of billVoucherSpecs(bill, supplier, pid)) {
      const vid = bill[spec.voucherField];
      if (vid) reverses.push({ ...spec, action: "reverse", refKey: `bill:${billKey}`, existingVoucherId: vid });
    }
  }
  for (const bill of newBills) {
    const billKey = key(bill.invoiceNo || "");
    const prev = oldBills.get(billKey);
    const expected = billVoucherSignature(bill, supplier, pid);
    if (prev?.voucherSignature === expected) continue;
    if (prev && prev.voucherSignature !== undefined) {
      for (const spec of billVoucherSpecs(prev, supplier, pid)) {
        const vid = prev[spec.voucherField];
        if (vid) reverses.push({ ...spec, action: "reverse", refKey: `bill:${billKey}`, existingVoucherId: vid });
      }
      for (const spec of billVoucherSpecs(bill, supplier, pid)) posts.push({ ...spec, action: "post", refKey: `bill:${billKey}` });
      continue;
    }
    for (const spec of billVoucherSpecs(bill, supplier, pid)) {
      if (!bill[spec.voucherField]) posts.push({ ...spec, action: "post", refKey: `bill:${billKey}` });
    }
  }
  const oldReturns = new Map((oldDraft.purchaseReturns || []).map(ret => [ret.id || "", ret]));
  const newReturns = nextDraft.purchaseReturns || [];
  for (const ret of oldDraft.purchaseReturns || []) {
    if (!ret.id || !ret.accountingVoucherId) continue;
    const previousSpec = returnVoucherSpec(ret, supplier, pid);
    const replacement = newReturns.find(item => item.id === ret.id);
    const replacementSpec = replacement ? returnVoucherSpec(replacement, supplier, pid) : null;
    if (!replacement || !previousSpec || !replacementSpec || JSON.stringify(previousSpec) !== JSON.stringify(replacementSpec)) {
      if (previousSpec) reverses.push({ ...previousSpec, action: "reverse", refKey: `return:${ret.id}`, existingVoucherId: ret.accountingVoucherId });
    }
  }
  for (const ret of newReturns) {
    if (!ret.id) continue;
    const spec = returnVoucherSpec(ret, supplier, pid);
    const previous = oldReturns.get(ret.id);
    const previousSpec = previous ? returnVoucherSpec(previous, supplier, pid) : null;
    const unchangedPosted = Boolean(previous?.accountingVoucherId && previousSpec && spec && JSON.stringify(previousSpec) === JSON.stringify(spec));
    if (spec && !unchangedPosted) posts.push({ ...spec, action: "post", refKey: `return:${ret.id}` });
  }
  const oldNotes = new Map((oldDraft.supplierNotes || []).map(note => [note.id || "", note]));
  const newNotes = nextDraft.supplierNotes || [];
  for (const note of oldDraft.supplierNotes || []) {
    if (!note.id || !note.accountingVoucherId) continue;
    const previousSpec = noteVoucherSpec(note, supplier, pid);
    const replacement = newNotes.find(item => item.id === note.id);
    const replacementSpec = replacement ? noteVoucherSpec(replacement, supplier, pid) : null;
    if (!replacement || !previousSpec || !replacementSpec || JSON.stringify(previousSpec) !== JSON.stringify(replacementSpec)) {
      if (previousSpec) reverses.push({ ...previousSpec, action: "reverse", refKey: `note:${note.id}`, existingVoucherId: note.accountingVoucherId });
    }
  }
  for (const note of newNotes) {
    if (!note.id) continue;
    const spec = noteVoucherSpec(note, supplier, pid);
    const previous = oldNotes.get(note.id);
    const previousSpec = previous ? noteVoucherSpec(previous, supplier, pid) : null;
    const unchangedPosted = Boolean(previous?.accountingVoucherId && previousSpec && spec && JSON.stringify(previousSpec) === JSON.stringify(spec));
    if (spec && !unchangedPosted) posts.push({ ...spec, action: "post", refKey: `note:${note.id}` });
  }
  return [...reverses, ...posts];
}
