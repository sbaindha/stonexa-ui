import { formatDate, money } from "../format";
import { buildCsv } from "../csvExport";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Boxes, Plus, Save, Pencil, Trash2, Search, CircleAlert, Scale, IndianRupee, Wallet, Layers, TrendingUp, Receipt } from "lucide-react";
import type { Language, Role } from "../types";
import { canDo, createApproval, ledgerRowForVoucher, logActivity, masterConfig, moduleDemo, readStoredRowsOrSeed, readStoredRowsStrict, upsertRowById } from "../data";
import { commitInventoryMovementsWithChanges, commitJournalEntryWithChanges, commitStorageTransaction, createJournalEntry, journalEntryForVoucher, readInventoryMovements, readJournal, type InventoryMovement, type JournalLine } from "../erpTransactions";
import { blockPurchaseValue, isPaymentWithinOutstanding, truckWeighment, calculateBlockChargeBreakdown, effectiveGstRateFromAmount, royaltyAmount, transportAmount, flatBlockPurchaseSharedExpenses, hasDuplicatePaymentReference, accountingVoucherRow, allocatePurchaseLandedCosts } from "../blockPurchaseCalculations";
import { collectPurchasePaymentReferences, hasDuplicateIds, hasDuplicateInvoice, hasDuplicatePermanentBlockIds, hasDuplicateTransporterBill, isValidDateOnly, isValidStoredSupplierBill, isValidStoredPurchaseTrip, isValidStoredSupplierAdjustmentNote } from "../blockPurchaseIntegrity";
import { isBlank, isFiniteNumber, isNonNegativeNumber, isPositiveNumber, toFiniteNumber, isFutureDate, isValidVehicleNo, isValidUpiId, flagInvalid, fieldByLabel } from "../validation";
import { sanitizeText } from "../security";
import { useDebouncedValue } from "../performance";
import Modal from "./Modal";
import { StatCard } from "./ui";
import { calculateAdvanceBalances, hasDuplicateAdvanceAdjustment, isValidAdvanceAdjustment } from "../advanceAdjustments";
import { createBlockPurchaseAdvanceAdjustmentEntry } from "../blockPurchaseAdvanceAccounting";
import { isValidStoredPurchaseReturn, type GstTreatment, type Phase2VoucherAction, type PurchaseReturn, type PurchaseTrip, type SupplierAdjustmentNote } from "../phase2Purchase";
import { planPurchaseReturnInventoryMovements } from "../purchaseReturnInventory";
import { billStatutoryAmounts, billVoucherSignature, billVoucherSpecs, clearDraftBillVoucherReferences, draftBills, phase2Summary, planPhase2Vouchers, setDraftBillVoucherReference, tripAllocations } from "../phase2Purchase";
import { PurchasePhase2Panel } from "./PurchasePhase2Panel";

type BlockMeasurement = { id: string; supplierMark: string; length: string; width: string; height: string; weightTon: string; quality: string; photoName: string; photoDataUrl: string; notes: string; permanentBlockId?: string; inwardedAt?: string };
export type SupplierBill = { freightMode?: "purchase_bill" | "transporter_bill"; transporterBillNo?: string; transporterName?: string; accountingVoucherId?: string; transporterVoucherId?: string; ownTruckFreightVoucherId?: string; invoiceNo: string; billDate: string; taxableAmount: string; discount?: string; roundOff?: string; gstInclusive?: boolean; gstRate: string; gstMode?: "rate" | "manual"; gstAmount?: string; freight: string; freightRate?: string; transportKm?: string; loadingExpense: string; royalty: string; royaltyRate?: string; otherExpense: string; notes: string; savedAt: string; gstTreatment?: GstTreatment; itcEligible?: boolean; tdsRate?: string; tdsSection?: string; tdsVoucherId?: string; voucherSignature?: string; ewayBillNo?: string; ownTruckFreight?: string };
type SupplierBillForm = Omit<SupplierBill, "savedAt">;
export type SupplierPayment = { id: string; accountingVoucherId?: string; isAdvance?: boolean; party?: string; date: string; amount: string; mode: "Cash" | "Bank Transfer" | "UPI" | "Cheque" | "Other"; reference: string; notes: string; savedAt: string };
type SupplierPaymentForm = Omit<SupplierPayment, "id" | "savedAt" | "isAdvance">;
type AdvanceAdjustment = { id: string; date: string; amount: string; notes: string; createdAt: string; accountingVoucherId?: string; reversedAt?: string; reversalNote?: string };
type PurchaseDocumentKind = "weighbridge" | "supplier-invoice" | "transport-bill" | "other";
type PurchaseDocument = { id: string; kind: PurchaseDocumentKind; name: string; dataUrl: string; sizeKb: number; at: string };
const DOC_KIND_LABELS: Record<PurchaseDocumentKind, [string, string]> = { weighbridge: ["Weighbridge Slip", "वे-ब्रिज पर्ची"], "supplier-invoice": ["Supplier Invoice", "सप्लायर इनवॉइस"], "transport-bill": ["Transport Bill", "ट्रांसपोर्ट बिल"], other: ["Other", "अन्य"] };
export type PurchaseDraft = {
  id: string; date: string; supplier: string; granite: string; location: string;
  rate: string; vehicleNo?: string; negotiatedBy: string; paymentTerms: string; loading: string;
  transport: string; notes: string; blocks: BlockMeasurement[]; weighmentMode: "individual" | "truck"; grossWeightTon: string; tareWeightTon: string; status: "Draft" | "Inwarded"; supplierBill?: SupplierBill; supplierBills?: SupplierBill[]; trips?: PurchaseTrip[]; purchaseReturns?: PurchaseReturn[]; supplierNotes?: SupplierAdjustmentNote[]; payments?: SupplierPayment[]; transporterPayments?: SupplierPayment[]; advanceAdjustments?: AdvanceAdjustment[]; documents?: PurchaseDocument[];
};
type PurchaseForm = Omit<PurchaseDraft, "id" | "status">;
const emptyBlock = (): BlockMeasurement => ({ id: `TMP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`, supplierMark: "", length: "", width: "", height: "", weightTon: "", quality: "Standard", photoName: "", photoDataUrl: "", notes: "" });
const KEY = "stonexa-block-purchase-drafts-v1";
function effectiveSupplierPaid(row: PurchaseDraft): number {
  return phase2Summary(row).supplierPaid;
}
function tripExpenseByPermanentBlock(draft: PurchaseDraft): Record<string, number> {
  const permanentByDraftId = new Map((draft.blocks || []).map(block => [block.id, block.permanentBlockId || block.id]));
  const totals: Record<string, number> = {};
  for (const trip of tripAllocations(draft).trips) {
    for (const row of trip.rows) {
      const permanentId = permanentByDraftId.get(row.id) || row.id;
      totals[permanentId] = Number(((totals[permanentId] || 0) + row.allocatedExpense).toFixed(2));
    }
  }
  return totals;
}
const emptyPaymentForm = (): SupplierPaymentForm => ({ date: localToday(), amount: "", mode: "Bank Transfer", reference: "", notes: "" });
const emptyBillForm = (): SupplierBillForm => ({ invoiceNo: "", billDate: localToday(), taxableAmount: "", discount: "0", roundOff: "0", gstInclusive: false, gstRate: "0", gstMode: "rate", gstAmount: "0", freightMode: "purchase_bill", transporterBillNo: "", transporterName: "", freight: "0", freightRate: "0", transportKm: "0", loadingExpense: "0", royalty: "0", royaltyRate: "0", otherExpense: "0", notes: "", gstTreatment: "taxable", itcEligible: true, tdsRate: "0", tdsSection: "", ewayBillNo: "", ownTruckFreight: "0" });
const emptyForm = (): PurchaseForm => ({ date: localToday(), supplier: "", granite: "", location: "Quarry", rate: "", vehicleNo: "", negotiatedBy: "", paymentTerms: "Credit", loading: "Supplier", transport: "Factory", notes: "", blocks: [], weighmentMode: "individual", grossWeightTon: "", tareWeightTon: "" });
function localToday(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
/* Master names (parties/granite) from localStorage, seed fallback when empty. */
function masterNames(key: string, fallback: string[]): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem("stonexa-master-records-v1") || "null");
    const record = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    const list = record && Array.isArray(record[key]) ? record[key] : key === "parties" && Array.isArray(raw) ? raw : [];
    const names = (list as Array<{ name?: unknown }>).map(item => typeof item?.name === "string" ? item.name.trim() : "").filter(Boolean);
    return names.length ? names : fallback;
  } catch { return fallback; }
}
function isDraft(value: unknown): value is PurchaseDraft {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<PurchaseDraft>;
  const validText = [row.id, row.date, row.supplier, row.granite, row.location, row.rate, row.negotiatedBy, row.paymentTerms, row.loading, row.transport, row.notes].every(item => typeof item === "string");
  const validRate = typeof row.rate === "string" && Number.isFinite(Number(row.rate)) && Number(row.rate) > 0 && Number(row.rate) <= 100000000;
  const validBlocks = row.blocks === undefined || (Array.isArray(row.blocks) && row.blocks.every(isBlockMeasurement));
  const validWeighment = (row.weighmentMode === undefined || row.weighmentMode === "individual" || row.weighmentMode === "truck") && (row.grossWeightTon === undefined || typeof row.grossWeightTon === "string") && (row.tareWeightTon === undefined || typeof row.tareWeightTon === "string");
  const validStatus = row.status === "Draft" || row.status === "Inwarded";
  const validBill = row.supplierBill === undefined || (!!row.supplierBill && typeof row.supplierBill === "object" && [row.supplierBill.invoiceNo, row.supplierBill.billDate, row.supplierBill.taxableAmount, row.supplierBill.gstRate, row.supplierBill.freight, row.supplierBill.loadingExpense, row.supplierBill.royalty, row.supplierBill.otherExpense, row.supplierBill.notes, row.supplierBill.savedAt].every(item => typeof item === "string"));
  const validPayments = row.payments === undefined || (Array.isArray(row.payments) && row.payments.every(payment => !!payment && typeof payment.id === "string" && typeof payment.date === "string" && typeof payment.amount === "string" && Number.isFinite(Number(payment.amount)) && Number(payment.amount) > 0 && (payment.isAdvance === undefined || typeof payment.isAdvance === "boolean") && ["Cash", "Bank Transfer", "UPI", "Cheque", "Other"].includes(payment.mode)));
  const validPurchaseDate = typeof row.date === "string" && isValidDateOnly(row.date) && !isFutureDate(row.date);
  const validBillValues = !row.supplierBill || isValidStoredSupplierBill(row.supplierBill);
  const validAdvanceAdjustments = row.advanceAdjustments === undefined || (Array.isArray(row.advanceAdjustments) && row.advanceAdjustments.every(item => !!item && typeof item.id === "string" && typeof item.date === "string" && isValidDateOnly(item.date) && !isFutureDate(item.date) && typeof item.amount === "string" && Number.isFinite(Number(item.amount)) && Number(item.amount) > 0 && typeof item.notes === "string" && typeof item.createdAt === "string" && (item.reversedAt === undefined || typeof item.reversedAt === "string") && (item.reversalNote === undefined || typeof item.reversalNote === "string")) && !hasDuplicateIds(row.advanceAdjustments.map(item => item.id)));
  const advanceReceivedAmount = (row.payments || []).filter(payment => payment.isAdvance).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const activeAdvanceAdjustmentAmount = (row.advanceAdjustments || []).filter(item => !item.reversedAt).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const validAdvanceTotals = activeAdvanceAdjustmentAmount <= advanceReceivedAmount + 0.005;
  const validDocuments = row.documents === undefined || Array.isArray(row.documents);
  const validPhase2Arrays = [row.supplierBills, row.trips, row.purchaseReturns, row.supplierNotes].every(v => v === undefined || Array.isArray(v));
  const validTransporterPayments = row.transporterPayments === undefined || (Array.isArray(row.transporterPayments) && row.transporterPayments.every(payment => !!payment && typeof payment.id === "string" && typeof payment.date === "string" && typeof payment.amount === "string" && Number.isFinite(Number(payment.amount)) && Number(payment.amount) > 0 && ["Cash", "Bank Transfer", "UPI", "Cheque", "Other"].includes(payment.mode) && isValidDateOnly(payment.date) && !isFutureDate(payment.date) && typeof payment.reference === "string" && typeof payment.notes === "string" && typeof payment.savedAt === "string") && !hasDuplicateIds(row.transporterPayments.map(payment => payment.id)));
  const validPaymentDetails = (!row.payments || (row.payments.every(payment => isValidDateOnly(payment.date) && !isFutureDate(payment.date)
    && Number.isFinite(Number(payment.amount)) && Number(payment.amount) > 0
    && typeof payment.reference === "string" && typeof payment.notes === "string" && typeof payment.savedAt === "string")
    && !hasDuplicateIds(row.payments.map(payment => payment.id)))) && validTransporterPayments && validAdvanceAdjustments && validAdvanceTotals && validDocuments && validPhase2Arrays;
  return validText && validRate && validBlocks && validWeighment && validStatus && validBill && validPayments && validPurchaseDate && validBillValues && validPaymentDetails;
}
function isBlockMeasurement(value: unknown): value is BlockMeasurement {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<BlockMeasurement>;
  return typeof row.id === "string" && typeof row.supplierMark === "string" && typeof row.length === "string" && typeof row.width === "string" && typeof row.height === "string" && typeof row.quality === "string" && typeof row.photoName === "string" && typeof row.photoDataUrl === "string" && typeof row.notes === "string" && (row.permanentBlockId === undefined || typeof row.permanentBlockId === "string") && (row.inwardedAt === undefined || typeof row.inwardedAt === "string");
}
function isPurchaseDocument(value: unknown): value is PurchaseDocument {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<PurchaseDocument>;
  return typeof row.id === "string" && row.id.trim() !== "" && ["weighbridge", "supplier-invoice", "transport-bill", "other"].includes(String(row.kind)) && typeof row.name === "string" && typeof row.dataUrl === "string" && row.dataUrl.startsWith("data:") && typeof row.sizeKb === "number" && Number.isFinite(row.sizeKb) && row.sizeKb >= 0 && typeof row.at === "string";
}
function isStoredPhase2Bill(value: unknown): value is SupplierBill {
  return isValidStoredSupplierBill(value);
}
function isStoredTrip(value: unknown): value is PurchaseTrip {
  return isValidStoredPurchaseTrip(value);
}
function isStoredReturn(value: unknown): value is PurchaseReturn {
  return isValidStoredPurchaseReturn(value);
}
function isStoredNote(value: unknown): value is SupplierAdjustmentNote {
  return isValidStoredSupplierAdjustmentNote(value);
}
let droppedDraftCount = 0;
function keepUniqueSubrecords<T extends { id: string }>(rows: T[] | undefined): T[] | undefined {
  if (!rows) return undefined;
  const seen = new Set<string>();
  return rows.filter(row => {
    const id = row.id.trim().toLocaleLowerCase();
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
function quarantineCorrupt() { try { const raw = localStorage.getItem(KEY); if (raw && !localStorage.getItem(KEY + ".corrupt-backup")) localStorage.setItem(KEY + ".corrupt-backup", raw); } catch { /* ignore */ } if (droppedDraftCount === 0) droppedDraftCount = 1; }
function readDrafts(): PurchaseDraft[] {
  droppedDraftCount = 0;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) { quarantineCorrupt(); return []; }
    const accepted: PurchaseDraft[] = [];
    const purchaseIds = new Set<string>();
    const permanentIds = new Set<string>();
    for (const candidate of value) {
      if (!isDraft(candidate)) { droppedDraftCount++; continue; }
      const row = candidate;
      const purchaseKey = row.id.trim().toLocaleLowerCase();
      const blocks = row.blocks || [];
      const blockIds = blocks.map(block => block.permanentBlockId || "").filter(Boolean);
      const blockKeys = blockIds.map(id => id.toLocaleLowerCase());
      if (!purchaseKey || purchaseIds.has(purchaseKey) || hasDuplicateIds(blocks.map(block => block.id))
        || hasDuplicatePermanentBlockIds(blockIds) || blockKeys.some(id => permanentIds.has(id))) { droppedDraftCount++; continue; }
      purchaseIds.add(purchaseKey);
      blockKeys.forEach(id => permanentIds.add(id));
      const keptDocuments = Array.isArray(row.documents) ? row.documents.filter(isPurchaseDocument) : [];
      const keptSupplierBills = Array.isArray(row.supplierBills) ? row.supplierBills.filter(isStoredPhase2Bill) : undefined;
      const keptTrips = keepUniqueSubrecords(Array.isArray(row.trips) ? row.trips.filter(isStoredTrip) : undefined);
      const keptReturns = keepUniqueSubrecords(Array.isArray(row.purchaseReturns) ? row.purchaseReturns.filter(isStoredReturn) : undefined);
      const keptNotes = keepUniqueSubrecords(Array.isArray(row.supplierNotes) ? row.supplierNotes.filter(isStoredNote) : undefined);
      const rawSubrecords = (Array.isArray(row.documents) ? row.documents.length : 0) + (Array.isArray(row.supplierBills) ? row.supplierBills.length : 0) + (Array.isArray(row.trips) ? row.trips.length : 0) + (Array.isArray(row.purchaseReturns) ? row.purchaseReturns.length : 0) + (Array.isArray(row.supplierNotes) ? row.supplierNotes.length : 0);
      const keptSubrecords = keptDocuments.length + (keptSupplierBills?.length || 0) + (keptTrips?.length || 0) + (keptReturns?.length || 0) + (keptNotes?.length || 0);
      if (rawSubrecords > keptSubrecords) droppedDraftCount += rawSubrecords - keptSubrecords;
      accepted.push({ ...row, payments: row.payments || [], blocks: blocks.map(block => ({ ...block, weightTon: typeof block.weightTon === "string" ? block.weightTon : "" })), weighmentMode: row.weighmentMode === "truck" ? "truck" : "individual", grossWeightTon: typeof row.grossWeightTon === "string" ? row.grossWeightTon : "", tareWeightTon: typeof row.tareWeightTon === "string" ? row.tareWeightTon : "", documents: keptDocuments, supplierBills: keptSupplierBills, trips: keptTrips, purchaseReturns: keptReturns, supplierNotes: keptNotes });
    }
    if (droppedDraftCount > 0) quarantineCorrupt();
    return accepted;
  } catch { quarantineCorrupt(); return []; }
}
const COUNTER_KEY = "stonexa-block-purchase-counters-v1";
function nextCounterNumber(prefix: string, scanMax: number): number {
  let store: Record<string, number> = {};
  try { const parsed: unknown = JSON.parse(localStorage.getItem(COUNTER_KEY) || "{}"); if (parsed && typeof parsed === "object") store = parsed as Record<string, number>; } catch { /* fresh */ }
  const next = Math.max(Number(store[prefix]) || 0, scanMax) + 1;
  store[prefix] = next;
  try { localStorage.setItem(COUNTER_KEY, JSON.stringify(store)); } catch { /* ignore */ }
  return next;
}
function nextBlockId(rows: PurchaseDraft[], reserved: string[] = [], year?: number): string {
  const prefix = `BLK-${Number.isInteger(year) ? year : new Date().getFullYear()}-`;
  const existing = rows.flatMap(row => row.blocks || []).map(block => block.permanentBlockId || "").concat(reserved);
  const max = existing.reduce((highest, id) => {
    if (!id.startsWith(prefix)) return highest;
    const suffix = Number(id.slice(prefix.length));
    return Number.isInteger(suffix) ? Math.max(highest, suffix) : highest;
  }, 0);
  return `${prefix}${String(nextCounterNumber(prefix, max)).padStart(4, "0")}`;
}
function nextPurchaseId(rows: PurchaseDraft[], year?: number): string {
  const prefix = `BP-${Number.isInteger(year) ? year : new Date().getFullYear()}-`;
  const max = rows.reduce((highest, row) => {
    if (!row.id.startsWith(prefix)) return highest;
    const suffix = Number(row.id.slice(prefix.length));
    return Number.isInteger(suffix) ? Math.max(highest, suffix) : highest;
  }, 0);
  return `${prefix}${String(nextCounterNumber(prefix, max)).padStart(4, "0")}`;
}

export function BlockPurchaseWorkspace({ language, role }: { language: Language; role: Role }) {
  const hi = language === "hi";
  const masterParties = useMemo(() => masterNames("parties", []), []);
  const canonicalMasterName = (name: string) => {
    const trimmed = name.trim();
    return masterParties.find(p => p.toLocaleLowerCase() === trimmed.toLocaleLowerCase()) || trimmed;
  };
  const masterGranites = useMemo(() => masterNames("granite", masterConfig.granite.seed.map(record => String(record.name ?? "")).filter(Boolean)), []);
  const canonicalGranite = (name: string) => {
    const trimmed = name.trim().replace(/\s+/g, " ");
    return masterGranites.find(g => g.toLocaleLowerCase() === trimmed.toLocaleLowerCase()) || trimmed.split(" ").map(word => word ? word[0].toLocaleUpperCase() + word.slice(1) : word).join(" ");
  };
  const [drafts, setDrafts] = useState<PurchaseDraft[]>(readDrafts);
  const [droppedCount, setDroppedCount] = useState(() => droppedDraftCount);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [submitSummary, setSubmitSummary] = useState<{ draftId: string; created: string[]; already: string[]; pending: string[]; actionKind?: "inward" | "bill" | "payment" } | null>(null);
  const [helpTopic, setHelpTopic] = useState<"draft" | "bill" | "payment" | null>(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [reportStatus, setReportStatus] = useState<"All" | "Draft" | "Inwarded">("All");
  const [showReports, setShowReports] = useState(false);
  const [activeStep, setActiveStep] = useState("bp-basics-title");
  useEffect(() => {
    if (!open) return;
    const ids = ["bp-basics-title", "bp-measurement-title", "bp-weighment-title", "bp-valuation-title", "bp-inward-title"];
    const obs = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) setActiveStep(entry.target.id); }), { rootMargin: "-30% 0px -60% 0px" });
    ids.forEach(id => { const el = document.getElementById(id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [open]);
  const [form, setForm] = useState<PurchaseForm>(emptyForm);
  const [blockEntry, setBlockEntry] = useState<BlockMeasurement>(emptyBlock);
  const [blockNotice, setBlockNotice] = useState("");
  const [storageWarning, setStorageWarning] = useState(() => droppedCount > 0);
  const [storageBaseline, setStorageBaseline] = useState<string | null>(() => { try { return localStorage.getItem(KEY); } catch { return null; } });
  const [storageConflict, setStorageConflict] = useState(false);
  const [phase2Id, setPhase2Id] = useState<string | null>(null);
  const [inwardExcluded, setInwardExcluded] = useState<string[]>([]);
  const [billEditingId, setBillEditingId] = useState<string | null>(null);
  const [billForm, setBillForm] = useState<SupplierBillForm>(emptyBillForm);
  const [billNotice, setBillNotice] = useState("");
  const [paymentEditingId, setPaymentEditingId] = useState<string | null>(null);
  const [paymentForm, setPaymentForm] = useState<SupplierPaymentForm>(emptyPaymentForm);
  const [paymentNotice, setPaymentNotice] = useState("");
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [paymentCreditor, setPaymentCreditor] = useState<"supplier" | "transporter">("supplier");
  const [advanceAdjustmentAmount, setAdvanceAdjustmentAmount] = useState("");
  const [advanceAdjustmentDate, setAdvanceAdjustmentDate] = useState(localToday());
  const [advanceAdjustmentNotes, setAdvanceAdjustmentNotes] = useState("");
  const [docDraftId, setDocDraftId] = useState<string | null>(null);
  const [docKind, setDocKind] = useState<PurchaseDocumentKind>("supplier-invoice");
  const [docNotice, setDocNotice] = useState("");
  const firstField = useRef<HTMLInputElement>(null);
  const newPaymentIdRef = useRef<string | null>(null);
  const billSnapshotRef = useRef("");
  const paymentSnapshotRef = useRef("");
  const requestCloseMain = useCallback(() => { const dirty = Boolean(editingId || JSON.stringify(form) !== JSON.stringify(emptyForm()) || JSON.stringify(blockEntry) !== JSON.stringify(emptyBlock())); if (dirty && !window.confirm(hi ? "बिना सेव किए बंद करें? भरे हुए बदलाव हट जाएँगे।" : "Close without saving? Your entered changes will be discarded.")) return; setOpen(false); }, [editingId, form, blockEntry, hi]);
  const closeBillGuarded = useCallback(() => { const dirty = billSnapshotRef.current !== "" && JSON.stringify(billForm) !== billSnapshotRef.current; if (dirty && !window.confirm(hi ? "बिना सेव किए बंद करें? भरे हुए बदलाव हट जाएँगे।" : "Close without saving? Your entered changes will be discarded.")) return; setBillEditingId(null); }, [billForm, hi]);
  const closePaymentGuarded = useCallback(() => { const dirty = paymentSnapshotRef.current !== "" && JSON.stringify(paymentForm) !== paymentSnapshotRef.current; if (dirty && !window.confirm(hi ? "बिना सेव किए बंद करें? भरे हुए बदलाव हट जाएँगे।" : "Close without saving? Your entered changes will be discarded.")) return; setPaymentEditingId(null); }, [paymentForm, hi]);

  useEffect(() => {
    if (storageWarning || storageConflict) return;
    try {
      const current = localStorage.getItem(KEY);
      const serialized = JSON.stringify(drafts);
      if (current === serialized) { if (storageBaseline !== current) setStorageBaseline(current); return; }
      if (current !== storageBaseline) { setStorageConflict(true); return; }
      localStorage.setItem(KEY, serialized);
      setStorageBaseline(serialized);
    } catch { setStorageWarning(true); }
  }, [drafts, storageWarning, storageConflict, storageBaseline]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY && event.newValue !== JSON.stringify(drafts)) setStorageConflict(true);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [drafts]);
  const storageMutationBlocked = () => {
    if (!storageWarning && !storageConflict) return false;
    const message = hi ? "Purchase storage recovery या दूसरे tab का conflict बाकी है। पहले latest data reload करें; कोई बदलाव सेव नहीं किया गया।" : "Purchase storage recovery or a change from another tab is pending. Reload the latest data before editing; no changes were saved.";
    setNotice(message); setBillNotice(message); setPaymentNotice(message); setDocNotice(message);
    return true;
  };
  useEffect(() => { if (open) firstField.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") requestCloseMain(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, requestCloseMain]);
  useEffect(() => {
    if (!billEditingId) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") closeBillGuarded(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [billEditingId, closeBillGuarded]);
  useEffect(() => {
    if (!paymentEditingId) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") closePaymentGuarded(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paymentEditingId, closePaymentGuarded]);
  useEffect(() => {
    const modalOpen = open || Boolean(billEditingId) || Boolean(paymentEditingId);
    if (!modalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open, billEditingId, paymentEditingId]);
  useEffect(() => {
    const modalOpen = open || Boolean(billEditingId) || Boolean(paymentEditingId);
    if (!modalOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = document.querySelector<HTMLElement>('.block-purchase-workspace [role="dialog"][aria-modal="true"]');
    if (!dialog) return;
    const getFocusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(element => element.getAttribute('aria-hidden') !== 'true' && element.getClientRects().length > 0);
    const focusable = getFocusable();
    (focusable[0] || dialog).focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = getFocusable();
      if (!items.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open, billEditingId, paymentEditingId]);

  const filteredDrafts = useMemo(() => {
    const q = debouncedSearch.trim().toLocaleLowerCase();
    const byStatus = reportStatus === "All" ? drafts : drafts.filter(row => row.status === reportStatus);
    const list = !q ? [...byStatus] : byStatus.filter(row => [row.id, row.date, row.supplier, row.granite, row.location, row.vehicleNo || "", draftBills(row).map(b => b.invoiceNo || "").join(" "), draftBills(row).map(b => b.billDate || "").join(" "), (row.blocks || []).map(b => b.permanentBlockId || "").join(" ")].some(value => value.toLocaleLowerCase().includes(q)));
    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [drafts, debouncedSearch, reportStatus]);

  // Reports, KPIs and CSV exports share the register's search + status filter.
  const reportRows = filteredDrafts;
  const averageRate = useMemo(() => { const ton = reportRows.reduce((sum, row) => sum + (row.blocks || []).reduce((x, b) => x + (Number(b.weightTon) || 0), 0), 0); const value = reportRows.reduce((sum, row) => sum + blockPurchaseValue((row.blocks || []).reduce((x, b) => x + (Number(b.weightTon) || 0), 0), Number(row.rate) || 0), 0); return ton > 0 ? value / ton : 0; }, [reportRows]);
  const reportTotals = useMemo(() => reportRows.reduce((totals, row) => {
    const ton = (row.blocks || []).reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0);
    const valuation = blockPurchaseValue(ton, Number(row.rate) || 0);
    const summary = phase2Summary(row);
    const invoice = summary.bills.reduce((sum, b) => sum + b.invoiceTotal, 0);
    const displayExpenses = Math.max(0, summary.grossPayable - invoice);
    const paid = (row.payments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
    const transporterPaid = (row.transporterPayments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
    totals.blocks += row.blocks?.length || 0; totals.ton += ton; totals.valuation += valuation; totals.invoice += invoice; totals.expenses += displayExpenses; totals.paid += paid; totals.outstanding += summary.supplierOutstanding; totals.supplierCredit += summary.supplierCredit; totals.transporterPaid += transporterPaid; totals.transporterOutstanding += summary.transporterOutstanding;
    return totals;
  }, { blocks: 0, ton: 0, valuation: 0, invoice: 0, expenses: 0, paid: 0, outstanding: 0, supplierCredit: 0, transporterPaid: 0, transporterOutstanding: 0 }), [reportRows]);
  const supplierReportRows = useMemo(() => {
    const grouped = new Map<string, { supplier: string; purchases: number; blocks: number; ton: number; valuation: number; paid: number; outstanding: number; supplierCredit: number }>();
    reportRows.forEach(row => {
      const displaySupplier = row.supplier.trim() || "Unspecified";
      const key = displaySupplier.toLocaleLowerCase();
      const item = grouped.get(key) || { supplier: displaySupplier, purchases: 0, blocks: 0, ton: 0, valuation: 0, paid: 0, outstanding: 0, supplierCredit: 0 };
      const ton = row.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0);
      const summary = phase2Summary(row);
      const paid = (row.payments || []).reduce((sum,payment)=>sum+Number(payment.amount||0),0);
      item.purchases += 1; item.blocks += row.blocks.length; item.ton += ton; item.valuation += blockPurchaseValue(ton, Number(row.rate)); item.paid += paid; item.outstanding += summary.supplierOutstanding; item.supplierCredit += summary.supplierCredit; grouped.set(key,item);
    });
    return [...grouped.values()].sort((a,b)=>a.supplier.localeCompare(b.supplier));
  }, [reportRows]);
  const exportCsv = (kind: "purchase" | "blocks") => {

    const rows: string[][] = kind === "purchase" ? [
      ["Purchase No", "Date", "Supplier", "Granite", "Location", "Status", "Rate INR per TON", "Block Count", "Weight TON", "Block Valuation INR", "Invoice Total INR", "Additional Expenses INR", "Paid INR", "Outstanding INR", "Supplier Credit INR", "Transporter Paid INR", "Transporter Outstanding INR"],
      ...reportRows.map(row => { const ton = row.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0); const valuation = blockPurchaseValue(ton, Number(row.rate)); const summary = phase2Summary(row); const invoice = summary.bills.reduce((s, b) => s + b.invoiceTotal, 0); const displayExpenses = Math.max(0, summary.grossPayable - invoice); const paid = effectiveSupplierPaid(row); const transporterPaid = (row.transporterPayments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0); return [row.id,row.date,row.supplier,canonicalGranite(row.granite),row.location,row.status,row.rate,String(row.blocks.length),ton.toFixed(3),valuation.toFixed(2),invoice.toFixed(2),displayExpenses.toFixed(2),paid.toFixed(2),summary.supplierOutstanding.toFixed(2),summary.supplierCredit.toFixed(2),transporterPaid.toFixed(2),summary.transporterOutstanding.toFixed(2)]; })
    ] : [
      ["Purchase No", "Permanent Block ID", "Temporary ID", "Supplier", "Granite", "Supplier Mark", "Length FT", "Width FT", "Height FT", "Volume CFT", "Weight TON", "Quality", "Inward Status"],
      ...reportRows.flatMap(row => row.blocks.map(block => [row.id,block.permanentBlockId || "",block.id,row.supplier,canonicalGranite(row.granite),block.supplierMark,block.length,block.width,block.height,(Number(block.length)*Number(block.width)*Number(block.height)).toFixed(2),block.weightTon,block.quality,row.status]))
    ];
    const csv = "\uFEFF" + buildCsv(rows);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = kind === "purchase" ? "stonexa-purchase-report.csv" : "stonexa-block-wise-report.csv"; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const truckCheck = truckWeighment(Number(form.grossWeightTon), Number(form.tareWeightTon), form.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0));
  const truckNet = truckCheck.netTon;
  const allocatedTon = form.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0);
  const measuredTon = form.weighmentMode === "truck" && truckNet > 0 ? truckNet : allocatedTon;
  const purchaseValue = blockPurchaseValue(measuredTon, Number(form.rate) || 0);
  const phase2Draft = drafts.find(row => row.id === phase2Id);
  const billDraft = drafts.find(row => row.id === billEditingId);
  const billValuation = billDraft ? billDraft.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0) * Number(billDraft.rate), 0) : 0;
  const billTotalTon = billDraft ? billDraft.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0) : 0;
  const billBase = Math.max(0, Number(billForm.taxableAmount) || 0);
  const royaltyRateNum = Number(billForm.royaltyRate) || 0;
  const computedRoyalty = royaltyRateNum > 0 ? royaltyAmount(billTotalTon, royaltyRateNum) : (Number(billForm.royalty) || 0);
  const computedFreight = billForm.freightRate === "" ? (Number(billForm.freight) || 0) : transportAmount(billTotalTon, Number(billForm.freightRate) || 0, Number(billForm.transportKm) || 0);
  const billStat = billStatutoryAmounts({ taxableAmount: billBase, discount: billForm.discount || "0", roundOff: billForm.roundOff || "0", gstInclusive: billForm.gstInclusive, gstRate: billForm.gstRate, gstMode: billForm.gstMode, gstAmount: billForm.gstAmount, gstTreatment: billForm.gstTreatment, itcEligible: billForm.itcEligible, tdsRate: billForm.tdsRate || "0", freightMode: billForm.freightMode, freight: computedFreight, loadingExpense: billForm.loadingExpense, royalty: computedRoyalty, otherExpense: billForm.otherExpense });
  const billGst = billStat.gst;
  const billInvoiceTotal = billStat.invoiceTotal;
  const billExpenses = computedFreight + (Number(billForm.loadingExpense) || 0) + computedRoyalty + (Number(billForm.otherExpense) || 0) + (Number(billForm.ownTruckFreight) || 0);
  const billLandedTotal = billStat.invoiceTotal + billExpenses;
  const billCostBeforeGst = billStat.taxableAfterDiscount + billExpenses;
  const openBill = (row: PurchaseDraft) => {
    if (!canDo(role, "purchase", "add") || row.status !== "Inwarded") {
      setNotice(hi ? "Supplier Bill बदलने की अनुमति नहीं है या खरीद inward नहीं हुई है।" : "You cannot edit this bill, or the purchase is not inwarded."); return;
    }
    setBillEditingId(row.id);
    const billFormValue: SupplierBillForm = row.supplierBill ? { invoiceNo: row.supplierBill.invoiceNo, billDate: row.supplierBill.billDate, taxableAmount: row.supplierBill.taxableAmount, discount: row.supplierBill.discount || "0", roundOff: row.supplierBill.roundOff || "0", gstInclusive: row.supplierBill.gstInclusive || false, gstRate: row.supplierBill.gstRate, gstMode: row.supplierBill.gstMode || "rate", gstAmount: row.supplierBill.gstAmount || "0", freight: row.supplierBill.freight, freightRate: Number(row.supplierBill.freightRate || 0) > 0 ? row.supplierBill.freightRate : (Number(row.supplierBill.freight || 0) > 0 ? "" : "0"), transportKm: row.supplierBill.transportKm || "0", royaltyRate: row.supplierBill.royaltyRate || "0", freightMode: row.supplierBill.freightMode || "purchase_bill", transporterBillNo: row.supplierBill.transporterBillNo || "", transporterName: row.supplierBill.transporterName || "", loadingExpense: row.supplierBill.loadingExpense, royalty: row.supplierBill.royalty, otherExpense: row.supplierBill.otherExpense, notes: row.supplierBill.notes, gstTreatment: row.supplierBill.gstTreatment || "taxable", itcEligible: row.supplierBill.itcEligible ?? true, tdsRate: row.supplierBill.tdsRate || "0", tdsSection: row.supplierBill.tdsSection || "", ewayBillNo: row.supplierBill.ewayBillNo || "", ownTruckFreight: row.supplierBill.ownTruckFreight || "0" } : { ...emptyBillForm(), taxableAmount: String(row.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0) * Number(row.rate), 0).toFixed(2)) };
    setBillForm(billFormValue);
    billSnapshotRef.current = JSON.stringify(billFormValue);
    setBillNotice("");
  };
  const paymentDraft = drafts.find(row => row.id === paymentEditingId);
  const docDraft = drafts.find(row => row.id === docDraftId);
  const paymentPaid = paymentDraft?.payments?.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0) || 0;
  const supplierAdvancePaidRaw = paymentDraft?.payments?.filter(payment => payment.isAdvance).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0) || 0;
  const paymentSummary = paymentDraft ? phase2Summary(paymentDraft) : null;
  const transporterPaid = paymentDraft?.transporterPayments?.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0) || 0;
  const transporterPaymentOutstanding = paymentSummary?.transporterOutstanding ?? 0;
  const advanceBalances = calculateAdvanceBalances(paymentDraft?.payments || [], paymentDraft?.advanceAdjustments || [], paymentSummary?.netSupplierPayable ?? Number.POSITIVE_INFINITY, paymentPaid - supplierAdvancePaidRaw);
  const advancePaid = advanceBalances.received;
  const advanceAdjusted = advanceBalances.adjusted;
  const supplierPaymentOutstanding = paymentSummary?.supplierOutstanding ?? 0;
  const activePayments = paymentCreditor === "supplier" ? (paymentDraft?.payments || []) : (paymentDraft?.transporterPayments || []);
  const activeOutstanding = paymentCreditor === "supplier" ? supplierPaymentOutstanding : transporterPaymentOutstanding;
  const activePaid = paymentCreditor === "supplier" ? (paymentSummary?.supplierPaid ?? 0) : transporterPaid;
  const advanceAvailable = advanceBalances.available;
  const advanceAdjustableNow = advanceBalances.adjustableNow;
  const migrateLegacyAdvanceAdjustments = (row: PurchaseDraft) => {
    let nextRows = [...drafts];
    let nextRow = row;
    let migrated = 0;
    for (const adjustment of row.advanceAdjustments || []) {
      if (adjustment.reversedAt) continue;
      let journalRows = readJournal(localStorage);
      let voucherId = adjustment.accountingVoucherId;
      if (voucherId && !journalRows.some(item => item.id === voucherId && item.sourceId === voucherId)) throw new Error("An advance adjustment points to a missing Journal entry. No further changes were made.");
      if (!voucherId) {
        const source = createBlockPurchaseAdvanceAdjustmentEntry(row.id, row.supplier, row.supplierBill?.invoiceNo || row.id, adjustment);
        voucherId = postVoucher("AADJ", row.supplier, source.description, Number(adjustment.amount), "Adjustment", adjustment.date, source.lines) || undefined;
        if (!voucherId) throw new Error("A legacy advance adjustment could not be posted to Accounting, Ledger and Journal.");
        journalRows = readJournal(localStorage);
      }
      const linkedEntry = journalRows.find(item => item.id === voucherId && item.sourceId === voucherId);
      if (!linkedEntry) throw new Error("The advance adjustment voucher is not linked to the Journal.");
      const existingReversal = journalRows.find(item => item.sourceModule === "blockPurchase" && item.description === `Reversal of ${linkedEntry.description} [${linkedEntry.id}]`);
      if (adjustment.accountingVoucherId && !existingReversal) continue;
      const updatedAdjustment = { ...adjustment, accountingVoucherId: voucherId, ...(existingReversal ? { reversedAt: existingReversal.date + "T00:00:00.000Z", reversalNote: "Previously reversed in Journal" } : {}) };
      nextRow = { ...nextRow, advanceAdjustments: (nextRow.advanceAdjustments || []).map(item => item.id === adjustment.id ? updatedAdjustment : item) };
      nextRows = nextRows.map(item => item.id === row.id ? nextRow : item);
      commitStorageTransaction(localStorage, { [KEY]: JSON.stringify(nextRows) }, "block-purchase.advance.adjustment.migrate", row.id);
      migrated += 1;
    }
    if (migrated) {
      setDrafts(nextRows);
      setNotice(hi ? `${migrated} पुराने advance adjustment अब Journal में reconcile हो गए।` : `${migrated} legacy advance adjustment(s) were reconciled to the Journal.`);
    }
    return nextRow;
  };
  const openPayments = (row: PurchaseDraft) => {
    if (!canDo(role, "purchase", "add") || row.status !== "Inwarded") {
      setNotice(hi ? "भुगतान दर्ज करने से पहले inward आवश्यक है।" : "An inwarded purchase is required before recording payment."); return;
    }
    try { migrateLegacyAdvanceAdjustments(row); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Advance adjustment reconciliation failed."); return; }
    setPaymentEditingId(row.id); setPaymentForm(emptyPaymentForm()); paymentSnapshotRef.current = JSON.stringify(emptyPaymentForm()); setPaymentCreditor("supplier"); setPaymentNotice(""); setEditingPaymentId(null); setAdvanceAdjustmentAmount(""); setAdvanceAdjustmentDate(localToday()); setAdvanceAdjustmentNotes(""); newPaymentIdRef.current = `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  };
  const startEditPayment = (payment: SupplierPayment) => { const pf = { date: payment.date, amount: String(Number(payment.amount) || ""), mode: payment.mode, reference: payment.reference, notes: payment.notes }; setPaymentForm(pf); paymentSnapshotRef.current = JSON.stringify(pf); setEditingPaymentId(payment.id); setPaymentNotice(""); };
  const postVoucher = (prefix: string, party: string, description: string, amount: number, mode: string, date: string, lines?: JournalLine[]): string | null => {
    if (!party.trim() || !Number.isFinite(amount) || amount <= 0) return null;
    const accountingKey = "stonexa-module-accounting-v1";
    const ledgerKey = "stonexa-module-ledger-v1";
    let accRows: string[][];
    let ledRows: string[][];
    try {
      accRows = readStoredRowsStrict(accountingKey, (moduleDemo.accounting?.rows ?? []).map(r => [...r]));
      ledRows = readStoredRowsStrict(ledgerKey, (moduleDemo.ledger?.rows ?? []).map(r => [...r]));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Accounting or Ledger storage is malformed.";
      setNotice(message); setBillNotice(message); setPaymentNotice(message);
      return null;
    }
    const vr = accountingVoucherRow(accRows, prefix, party, description, amount, mode, date);
    if (!vr) {
      // Idempotent retry: an earlier attempt may have posted this exact voucher but failed to persist the draft. Return its id instead of double-posting.
      const amt = Math.round(amount * 100) / 100;
      const existing = accRows.find(r => (r[1] || "").trim() === party.trim() && r[2] === description && Math.round((Number(String(r[3] ?? "").replace(/[₹,]/g, "")) || 0) * 100) / 100 === amt);
      if (!existing) return null;
      const journal = readJournal(window.localStorage);
      return ledRows.some(r => r[6] === existing[0]) && journal.some(entry => entry.sourceId === existing[0]) ? existing[0] : null;
    }
    const lr = ledgerRowForVoucher(ledRows, vr);
    if (!lr) return null;
    try {
      const journal = lines && lines.length ? createJournalEntry({ sourceId: vr[0], sourceModule: "blockPurchase", type: description, date: vr[5] && vr[5] !== "—" ? vr[5] : localToday(), description, lines }) : journalEntryForVoucher(vr);
      if (!journal) return null;
      const result = commitJournalEntryWithChanges(window.localStorage, {
        [accountingKey]: JSON.stringify([...accRows, vr]),
        [ledgerKey]: JSON.stringify([...ledRows, lr]),
      }, journal);
      if (!result.ok) return null;
    } catch {
      return null;
    }
    return vr[0];
  };
  const reverseVoucher = (party: string, description: string, amount: number, date: string, originalVoucherId?: string, lines?: JournalLine[]): string | null => {
    const reference = originalVoucherId || `legacy-${Date.now()}`;
    const flipped = lines?.length ? lines.map(line => ({ account: line.account, debit: line.credit, credit: line.debit })) : undefined;
    return postVoucher("RV", party, `Reversal of ${description} [${reference}]`, amount, "Reversal", date, flipped);
  };
  const createdStepsFor = (draft: PurchaseDraft): string[] => {
    const lines: string[] = [];
    lines.push(hi ? `Purchase Draft ${draft.id} बनाया गया` : `Purchase Draft ${draft.id} created`);
    const permanentIds = (draft.blocks || []).map(block => block.permanentBlockId).filter(Boolean) as string[];
    if (permanentIds.length) {
      lines.push(hi ? `Permanent Block ID जारी हुईं: ${permanentIds.join(", ")}` : `Permanent Block IDs issued: ${permanentIds.join(", ")}`);
      lines.push(hi ? `Block Yard में ${permanentIds.length} ब्लॉक जोड़े गए` : `Block Yard: ${permanentIds.length} block(s) added`);
      lines.push(hi ? "Inventory Movement (IN) entries पोस्ट हुए" : "Inventory Movement (IN) entries posted");
    }
    draftBills(draft).forEach(bill => {
      if (bill.invoiceNo) lines.push(hi ? `Supplier Bill ${bill.invoiceNo} सेव हुआ` : `Supplier bill ${bill.invoiceNo} saved`);
      const vids = [bill.accountingVoucherId, bill.transporterVoucherId, bill.tdsVoucherId, bill.ownTruckFreightVoucherId].filter(Boolean) as string[];
      if (vids.length) lines.push(`${hi ? "Bill voucher" : "Bill vouchers"}: ${vids.join(", ")}`);
    });
    const paymentVids = [...(draft.payments || []), ...(draft.transporterPayments || [])].map(payment => payment.accountingVoucherId).filter(Boolean) as string[];
    if (paymentVids.length) lines.push(hi ? `भुगतान voucher पोस्ट हुए: ${paymentVids.join(", ")}` : `Payment vouchers posted: ${paymentVids.join(", ")}`);
    const advanceAdjustmentVids = (draft.advanceAdjustments || []).map(adjustment => adjustment.accountingVoucherId).filter(Boolean) as string[];
    if (advanceAdjustmentVids.length) lines.push(hi ? `Advance adjustment voucher: ${advanceAdjustmentVids.join(", ")}` : `Advance adjustment vouchers: ${advanceAdjustmentVids.join(", ")}`);
    const returnVids = ((draft.purchaseReturns || []) as Array<{ accountingVoucherId?: string }>).map(ret => ret.accountingVoucherId).filter(Boolean) as string[];
    if (returnVids.length) lines.push(hi ? `Purchase return voucher: ${returnVids.join(", ")}` : `Purchase return vouchers: ${returnVids.join(", ")}`);
    const noteVids = ((draft.supplierNotes || []) as Array<{ accountingVoucherId?: string }>).map(note => note.accountingVoucherId).filter(Boolean) as string[];
    if (noteVids.length) lines.push(hi ? `Debit/Credit note voucher: ${noteVids.join(", ")}` : `Debit/Credit note vouchers: ${noteVids.join(", ")}`);
    return lines;
  };
  const pendingStepsFor = (draft: PurchaseDraft): Array<{ kind: "inward" | "bill" | "payment"; text: string }> => {
    const steps: Array<{ kind: "inward" | "bill" | "payment"; text: string }> = [];
    const notInwarded = (draft.blocks || []).filter(block => !block.permanentBlockId).length;
    if (notInwarded > 0) steps.push({ kind: "inward", text: hi ? `${notInwarded} ब्लॉक का inward बाकी है` : `Inward pending for ${notInwarded} block(s)` });
    if (draft.status === "Inwarded" && draftBills(draft).length === 0) steps.push({ kind: "bill", text: hi ? "Supplier Bill डालना बाकी है" : "Supplier Bill pending" });
    const summary = phase2Summary(draft);
    if (summary.supplierOutstanding > 0.005) steps.push({ kind: "payment", text: hi ? `Supplier भुगतान बाकी है: ₹${money(summary.supplierOutstanding)}` : `Supplier payment pending: ₹${money(summary.supplierOutstanding)}` });
    if (summary.transporterOutstanding > 0.005) steps.push({ kind: "payment", text: hi ? `Transporter भुगतान बाकी है: ₹${money(summary.transporterOutstanding)}` : `Transporter payment pending: ₹${money(summary.transporterOutstanding)}` });
    return steps;
  };
  const showSubmitSummary = (draft: PurchaseDraft, created: string[]) => {
    const pending = pendingStepsFor(draft);
    const already = createdStepsFor(draft).filter(line => !created.includes(line));
    setSubmitSummary({ draftId: draft.id, created, already, pending: pending.map(step => step.text), actionKind: pending[0]?.kind });
  };
  const savePayment = () => {
    if (storageMutationBlocked()) return;
    if (!canDo(role, "purchase", "add")) { setPaymentNotice(hi ? "आपको भुगतान दर्ज करने की अनुमति नहीं है।" : "You do not have permission to record payments."); return; }
    if (!paymentEditingId || !paymentDraft || paymentDraft.status !== "Inwarded") return;
    const amount = Number(paymentForm.amount);
    const outstanding = paymentCreditor === "supplier" ? supplierPaymentOutstanding : transporterPaymentOutstanding;
    const editingOld = editingPaymentId ? ((paymentCreditor === "supplier" ? (paymentDraft.payments || []) : (paymentDraft.transporterPayments || [])).find(item => item.id === editingPaymentId) || null) : null;
    const isSupplierAdvance = paymentCreditor === "supplier" && (!paymentDraft.supplierBill || Boolean(editingOld?.isAdvance));
    const outstandingLimit = editingOld ? outstanding + (Number(editingOld.amount) || 0) : outstanding;
    if (!isValidDateOnly(paymentForm.date) || isFutureDate(paymentForm.date) || isBlank(paymentForm.amount) || !isFiniteNumber(amount) || (!isSupplierAdvance && !isPaymentWithinOutstanding(amount, outstandingLimit)) || !["Cash", "Bank Transfer", "UPI", "Cheque", "Other"].includes(paymentForm.mode)) {
      setPaymentNotice(hi ? "मान्य भुगतान राशि दर्ज करें। राशि संबंधित creditor के बकाया से अधिक नहीं हो सकती।" : "Enter a valid payment amount. It cannot exceed this creditor's outstanding balance."); return;
    }
    if (paymentForm.date < paymentDraft.date) { setPaymentNotice(hi ? "भुगतान तारीख खरीद तारीख से पहले नहीं हो सकती।" : "Payment date cannot be before the purchase date."); return; }
    if (editingOld?.isAdvance && amount > advancePaid + 0.005) { setPaymentNotice(hi ? "Advance राशि कुल दर्ज advances से अधिक नहीं हो सकती।" : "Advance amount cannot exceed total advances recorded."); return; }
    const reference = paymentForm.reference.trim();
    if (paymentForm.mode !== "Cash" && !reference) { setPaymentNotice(hi ? "गैर-नकद भुगतान के लिए संदर्भ संख्या जरूरी है।" : "A transaction reference is required for non-cash payments."); return; }
    if (paymentForm.mode === "UPI" && reference.includes("@") && !isValidUpiId(reference)) { setPaymentNotice(hi ? "सही UPI ID डालें (जैसे name@okbank) या transaction reference डालें।" : "Enter a valid UPI ID (e.g. name@okbank) or a transaction reference."); return; }
    const allRefs = collectPurchasePaymentReferences(drafts, editingPaymentId ?? undefined);
    if (hasDuplicatePaymentReference(reference, allRefs)) { setPaymentNotice(hi ? "यह transaction reference पहले दर्ज है।" : "This transaction reference is already recorded."); return; }
    if (editingOld?.isAdvance && advanceAdjusted > advancePaid - (Number(editingOld.amount) || 0) + amount + 0.005) {
      setPaymentNotice(hi ? "इस advance का कुछ हिस्सा पहले समायोजित हो चुका है। पहले adjustment reverse करें।" : "Part of this advance is already allocated. Reverse the adjustment before reducing this payment."); return;
    }
    const payment: SupplierPayment = editingOld ? { ...paymentForm, id: editingOld.id, amount: amount.toFixed(2), reference: paymentForm.reference.trim(), notes: paymentForm.notes.trim(), savedAt: editingOld.savedAt } : { ...paymentForm, id: newPaymentIdRef.current || `PAY-${Date.now()}-${Math.random().toString(36).slice(2,6)}`, amount: amount.toFixed(2), reference: paymentForm.reference.trim(), notes: paymentForm.notes.trim(), savedAt: new Date().toISOString() };
    const creditorName = editingOld?.party?.trim() || (paymentCreditor === "supplier" ? paymentDraft.supplier : (paymentDraft.supplierBill?.transporterName || draftBills(paymentDraft).find(bill => bill.freightMode === "transporter_bill")?.transporterName || ""));
    const paymentDescription = isSupplierAdvance ? `Block purchase supplier advance payment ${payment.id}` : `Block purchase payment ${payment.id}`;
    const oldPaymentJournal = editingOld?.accountingVoucherId
      ? readJournal(localStorage).find(entry => entry.id === editingOld.accountingVoucherId && entry.sourceId === editingOld.accountingVoucherId)
      : undefined;
    if (editingOld?.accountingVoucherId && !oldPaymentJournal) {
      setPaymentNotice(hi ? "पुराने भुगतान की Journal entry नहीं मिली। बदलाव रोक दिया गया है; पहले Ledger/Journal मिलान करें।" : "The original payment journal entry is missing. The edit was stopped; reconcile the Ledger and Journal first.");
      return;
    }
    if (amount > 100000) {
      if (editingOld) {
        setPaymentNotice(hi ? "₹1 लाख से अधिक के मौजूदा भुगतान में बदलाव करने से पहले उसे अलग से reverse करें।" : "Reverse the existing payment separately before revising a payment above ₹1,00,000.");
        return;
      }
      const approvalPayment = { ...payment, party: creditorName, isAdvance: paymentCreditor === "supplier" ? isSupplierAdvance : false };
      const approvalPayload = {
        version: 1,
        purchaseId: paymentEditingId,
        creditor: paymentCreditor,
        party: creditorName,
        description: `${paymentDescription}${reference ? " " + reference : ""}`,
        payment: approvalPayment,
      };
      if (!createApproval("Payment approval", payment.id, "BLOCK_PURCHASE_PAYMENT:" + JSON.stringify(approvalPayload))) {
        setPaymentNotice(hi ? "Approval request सेव नहीं हुई। कोई payment या voucher post नहीं हुआ।" : "Approval request could not be saved. No payment or voucher was posted.");
        return;
      }
      logActivity(paymentEditingId, "high-value payment submitted for approval");
      setEditingPaymentId(null);
      setPaymentForm(emptyPaymentForm());
      newPaymentIdRef.current = `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setPaymentNotice(hi ? "भुगतान approval के लिए भेजा गया। मंजूरी से पहले Ledger, Journal या Paid balance में कोई entry नहीं बनेगी।" : "Payment submitted for approval. No Ledger, Journal or paid-balance entry is created until approval.");
      return;
    }
    const oldPaymentDescription = oldPaymentJournal?.description || (editingOld?.isAdvance ? `Block purchase supplier advance payment ${editingOld.id}` : `Block purchase payment ${editingOld?.id || ""}`);
    if (editingOld && !reverseVoucher(creditorName, oldPaymentDescription, Number(editingOld.amount) || 0, editingOld.date, editingOld.accountingVoucherId, oldPaymentJournal?.lines)) { setPaymentNotice(hi ? "पुराने भुगतान का accounting reversal सेव नहीं हुआ। कोई बदलाव नहीं किया गया।" : "Could not save the old payment reversal. No payment changes were made."); return; }
    const voucherId = postVoucher("PY", creditorName, `${paymentDescription}${editingOld ? ` (revision ${Date.now()})` : ""}${reference ? " " + reference : ""}`, amount, paymentForm.mode, paymentForm.date);
    if (!voucherId) {
      let restoreFailed = false;
      if (editingOld) {
        const restoredVoucherId = postVoucher("PY", creditorName, `Restoration of ${oldPaymentDescription} ${Date.now()}`, Number(editingOld.amount) || 0, editingOld.mode, editingOld.date, oldPaymentJournal?.lines);
        if (!restoredVoucherId) restoreFailed = true;
        else {
          const restoredPayment = { ...editingOld, accountingVoucherId: restoredVoucherId };
          const restoredDrafts = drafts.map(row => row.id === paymentEditingId
            ? (paymentCreditor === "supplier"
              ? { ...row, payments: (row.payments || []).map(item => item.id === editingOld.id ? restoredPayment : item) }
              : { ...row, transporterPayments: (row.transporterPayments || []).map(item => item.id === editingOld.id ? restoredPayment : item) })
            : row);
          try {
            commitStorageTransaction(localStorage, { [KEY]: JSON.stringify(restoredDrafts) }, "block-purchase.payment.restore", editingOld.id);
            setDrafts(restoredDrafts);
          } catch { restoreFailed = true; }
        }
      }
      setPaymentNotice(restoreFailed ? (hi ? "Accounting में भुगतान पोस्ट नहीं हुआ और पुराना भुगतान restore/link भी नहीं हो पाया — Accounting/Ledger की जाँच करें।" : "The payment could not be posted and the original payment could not be fully restored/relinked — please review Accounting/Ledger.") : (hi ? "Accounting में भुगतान पोस्ट नहीं हुआ। पुराना भुगतान restore हुआ।" : "The payment could not be posted. The original payment was restored.")); return;
    }
    const savedPayment = { ...payment, party: creditorName, isAdvance: paymentCreditor === "supplier" ? (editingOld?.isAdvance ?? isSupplierAdvance) : false, accountingVoucherId: voucherId };
    setDrafts(old => old.map(row => row.id === paymentEditingId ? (paymentCreditor === "supplier" ? { ...row, payments: editingOld ? (row.payments || []).map(item => item.id === editingOld.id ? savedPayment : item) : [...(row.payments || []), savedPayment] } : { ...row, transporterPayments: editingOld ? (row.transporterPayments || []).map(item => item.id === editingOld.id ? savedPayment : item) : [...(row.transporterPayments || []), savedPayment] }) : row));
    logActivity(paymentEditingId, `${paymentCreditor} payment recorded`);
    const nextPaymentDraft: PurchaseDraft = { ...paymentDraft, ...(paymentCreditor === "supplier" ? { payments: editingOld ? (paymentDraft.payments || []).map(item => item.id === editingOld.id ? savedPayment : item) : [...(paymentDraft.payments || []), savedPayment] } : { transporterPayments: editingOld ? (paymentDraft.transporterPayments || []).map(item => item.id === editingOld.id ? savedPayment : item) : [...(paymentDraft.transporterPayments || []), savedPayment] }) };
    showSubmitSummary(nextPaymentDraft, [`${voucherId} — ${hi ? "भुगतान पोस्ट हुआ" : "payment posted"} ₹${amount.toFixed(2)}${editingOld ? ` (${hi ? "पुराना voucher reverse हुआ" : "previous voucher reversed"})` : ""}`, hi ? "Ledger और Journal अपडेट हुए" : "Ledger and Journal updated"]);
    setEditingPaymentId(null); setPaymentForm(emptyPaymentForm()); newPaymentIdRef.current = `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`; setPaymentNotice(hi ? "भुगतान दर्ज हो गया।" : "Payment recorded. You can record another payment or close.");
  };
  const applyAdvanceAdjustment = () => {
    if (storageMutationBlocked()) return;
    if (!canDo(role, "purchase", "add") || !paymentDraft || !paymentDraft.supplierBill) {
      setPaymentNotice(hi ? "Advance adjustment के लिए supplier bill और अनुमति आवश्यक है।" : "A saved supplier bill and permission are required to adjust an advance."); return;
    }
    const legacyAdvance = (paymentDraft.payments || []).filter(payment => payment.isAdvance).find(payment => {
      if (!payment.accountingVoucherId) return true;
      const party = payment.party?.trim() || paymentDraft.supplier;
      const entry = readJournal(localStorage).find(item => item.id === payment.accountingVoucherId && item.sourceId === payment.accountingVoucherId);
      if (!entry) return true;
      const amount = Number(payment.amount) || 0;
      const hasAdvanceDebit = entry.lines.some(line => line.account === `Supplier Advances - ${party}` && line.debit >= amount - 0.005);
      const hasLegacyPayableDebit = entry.lines.some(line => line.account === `Accounts Payable - ${party}` && line.debit >= amount - 0.005);
      return !hasAdvanceDebit || hasLegacyPayableDebit;
    });
    if (legacyAdvance) {
      setPaymentNotice(hi ? "पुराना Supplier Advance सीधे Accounts Payable में पोस्ट हुआ था। पहले उस advance payment को Edit करके दोबारा सेव करें; इससे मूल voucher reverse होकर Supplier Advances में सही reclassify होगा। अभी कोई adjustment पोस्ट नहीं हुआ।" : "A legacy supplier advance was posted directly to Accounts Payable. Edit and save that advance once to reverse the old voucher and reclassify it to Supplier Advances. No adjustment was posted.");
      return;
    }
    const value = Number(advanceAdjustmentAmount);
    if (!isValidDateOnly(advanceAdjustmentDate) || isFutureDate(advanceAdjustmentDate) || !isValidAdvanceAdjustment(value, advanceAdjustableNow)) {
      setPaymentNotice(hi ? "Advance की उपलब्ध राशि के भीतर मान्य adjustment राशि दर्ज करें।" : "Enter a valid adjustment amount within the available supplier advance."); return;
    }
    if (hasDuplicateAdvanceAdjustment(paymentDraft.advanceAdjustments, { date: advanceAdjustmentDate, amount: value.toFixed(2), notes: advanceAdjustmentNotes.trim() })) {
      setPaymentNotice(hi ? "यह advance adjustment पहले दर्ज है।" : "This advance adjustment is already recorded."); return;
    }
    const adjustment: AdvanceAdjustment = { id: `ADV-ADJ-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, date: advanceAdjustmentDate, amount: value.toFixed(2), notes: advanceAdjustmentNotes.trim(), createdAt: new Date().toISOString() };
    try {
      const source = createBlockPurchaseAdvanceAdjustmentEntry(paymentDraft.id, paymentDraft.supplier, paymentDraft.supplierBill.invoiceNo || paymentDraft.id, adjustment);
      const voucherId = postVoucher("AADJ", paymentDraft.supplier, source.description, value, "Adjustment", advanceAdjustmentDate, source.lines);
      if (!voucherId) throw new Error("Advance adjustment could not be posted to Accounting, Ledger and Journal. No adjustment was saved.");
      const savedAdjustment = { ...adjustment, accountingVoucherId: voucherId };
      const nextDrafts = drafts.map(row => row.id === paymentDraft.id ? { ...row, advanceAdjustments: [...(row.advanceAdjustments || []), savedAdjustment] } : row);
      commitStorageTransaction(localStorage, { [KEY]: JSON.stringify(nextDrafts) }, "block-purchase.advance.adjustment.save", adjustment.id);
      setDrafts(nextDrafts);
      logActivity(paymentDraft.id, `supplier advance adjusted ${value.toFixed(2)}`);
      setAdvanceAdjustmentAmount(""); setAdvanceAdjustmentNotes("");
      setPaymentNotice(hi ? "Advance adjustment Journal में post हो गया। Accounts Payable और Supplier Advances दोनों reconcile हुए।" : "Advance adjustment posted to Journal. Accounts Payable and Supplier Advances are reconciled.");
    } catch (error) {
      setPaymentNotice(error instanceof Error ? error.message : "Advance adjustment could not be posted.");
    }
  };
  const reverseAdvanceAdjustment = (adjustmentId: string) => {
    if (storageMutationBlocked()) return;
    if (!canDo(role, "purchase", "add") || !paymentDraft) return;
    const adjustment = (paymentDraft.advanceAdjustments || []).find(item => item.id === adjustmentId);
    if (!adjustment || adjustment.reversedAt) return;
    if (!window.confirm(hi ? "इस advance adjustment को reverse करें? मूल रिकॉर्ड audit history में रहेगा।" : "Reverse this advance adjustment? The original record will remain in the audit history.")) return;
    if (!adjustment.accountingVoucherId) { setPaymentNotice(hi ? "इस adjustment की Journal entry नहीं मिली। पहले Payments विंडो दोबारा खोलकर legacy adjustment reconcile करें।" : "This adjustment has no linked Journal entry. Reopen Payments to reconcile the legacy adjustment first."); return; }
    try {
      const journalRows = readJournal(localStorage);
      const original = journalRows.find(entry => entry.id === adjustment.accountingVoucherId && entry.sourceId === adjustment.accountingVoucherId);
      if (!original) throw new Error("The linked advance adjustment Journal entry could not be found.");
      const reversalId = reverseVoucher(paymentDraft.supplier, original.description, Number(adjustment.amount), localToday(), original.id, original.lines);
      if (!reversalId) throw new Error("Advance adjustment reversal could not be posted to Accounting, Ledger and Journal. The original allocation remains active.");
      const reversedAt = new Date().toISOString();
      const nextDrafts = drafts.map(row => row.id === paymentDraft.id ? { ...row, advanceAdjustments: (row.advanceAdjustments || []).map(item => item.id === adjustmentId ? { ...item, reversedAt, reversalNote: "Reversed by authorized user" } : item) } : row);
      commitStorageTransaction(localStorage, { [KEY]: JSON.stringify(nextDrafts) }, "block-purchase.advance.adjustment.reverse", adjustmentId);
      setDrafts(nextDrafts);
      logActivity(paymentDraft.id, `supplier advance adjustment reversed ${adjustmentId}`);
      setPaymentNotice(hi ? "Advance adjustment reverse हुआ और Journal में reversal दर्ज हुआ।" : "Advance adjustment reversed and its Journal reversal was posted.");
    } catch (error) {
      setPaymentNotice(error instanceof Error ? error.message : "Advance adjustment reversal failed.");
    }
  };
  const removePayment = (row: PurchaseDraft, target: "supplier" | "transporter", paymentId: string) => {
    if (storageMutationBlocked()) return;
    if (!canDo(role, "purchase", "add")) return;
    if (!window.confirm(hi ? "क्या यह भुगतान हटाना चाहते हैं?" : "Remove this payment record?")) return;
    const payment = (target === "supplier" ? row.payments : row.transporterPayments)?.find(item => item.id === paymentId);
    if (!payment) return;
    if (target === "supplier" && payment.isAdvance) {
      const totalAdvance = (row.payments || []).filter(item => item.isAdvance).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
      const adjusted = (row.advanceAdjustments || []).filter(item => !item.reversedAt && !!item.accountingVoucherId).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
      if (totalAdvance - (Number(payment.amount) || 0) < adjusted - 0.005) { setPaymentNotice(hi ? "यह advance पहले समायोजित है। पहले adjustment reverse करें।" : "This advance is already allocated. Reverse its adjustment before removing the payment."); return; }
    }
    const party = payment.party?.trim() || (target === "supplier" ? row.supplier : (row.supplierBill?.transporterName || draftBills(row).find(bill => bill.freightMode === "transporter_bill")?.transporterName || ""));
    const originalPaymentJournal = payment.accountingVoucherId
      ? readJournal(localStorage).find(entry => entry.id === payment.accountingVoucherId && entry.sourceId === payment.accountingVoucherId)
      : undefined;
    if (payment.accountingVoucherId && !originalPaymentJournal) { setPaymentNotice(hi ? "मूल भुगतान Journal entry नहीं मिली; रिकॉर्ड सुरक्षित रखा गया।" : "The original payment journal entry is missing; the payment record was kept."); return; }
    const paymentDescription = originalPaymentJournal?.description || (payment.isAdvance ? `Block purchase supplier advance payment ${payment.id}` : `Block purchase payment ${payment.id}`);
    if (!reverseVoucher(party, paymentDescription, Number(payment.amount) || 0, payment.date, payment.accountingVoucherId, originalPaymentJournal?.lines)) { setPaymentNotice(hi ? "Accounting reversal सेव नहीं हुआ; भुगतान रिकॉर्ड सुरक्षित रखा गया।" : "Accounting reversal failed; the payment record was kept."); return; }
    setDrafts(old => old.map(item => item.id === row.id ? { ...item, ...(target === "supplier" ? { payments: (item.payments || []).filter(itemPayment => itemPayment.id !== paymentId) } : { transporterPayments: (item.transporterPayments || []).filter(itemPayment => itemPayment.id !== paymentId) }) } : item));
    logActivity(row.id, `${target} payment reversed and removed`);
    setPaymentNotice(hi ? "भुगतान हटाया गया और accounting में reversal दर्ज हुआ।" : "Payment removed and an accounting reversal was recorded.");
  };
  const printBill = () => { const w = window.open("", "_blank"); if (!w) return; const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;"); w.document.write(`<html><head><title>Supplier Bill</title></head><body><h2>Stonexa — Supplier Bill</h2><p>Purchase: ${esc(billDraft?.id || "")} · Supplier: ${esc(billDraft?.supplier || "")}</p><p>Invoice: ${esc(billForm.invoiceNo)} · Date: ${esc(billForm.billDate)}</p><table border="1" cellspacing="0" cellpadding="6"><tr><th>Item</th><th>Amount (₹)</th></tr><tr><td>Taxable (after discount)</td><td>${billStat.taxableAfterDiscount.toFixed(2)}</td></tr><tr><td>GST</td><td>${billGst.toFixed(2)}</td></tr><tr><td>Round Off</td><td>${billStat.roundOff.toFixed(2)}</td></tr><tr><td>Invoice Total</td><td>${billInvoiceTotal.toFixed(2)}</td></tr><tr><td>Freight</td><td>${computedFreight.toFixed(2)}</td></tr><tr><td>Loading</td><td>${(Number(billForm.loadingExpense) || 0).toFixed(2)}</td></tr><tr><td>Royalty</td><td>${computedRoyalty.toFixed(2)}</td></tr><tr><td>Other</td><td>${(Number(billForm.otherExpense) || 0).toFixed(2)}</td></tr><tr><td>Own Truck Freight</td><td>${(Number(billForm.ownTruckFreight) || 0).toFixed(2)}</td></tr><tr><td>TDS</td><td>${billStat.tds.toFixed(2)}</td></tr><tr><td><b>Supplier Payable</b></td><td><b>${billStat.supplierPayable.toFixed(2)}</b></td></tr><tr><td>Transporter Payable</td><td>${billStat.transporterPayable.toFixed(2)}</td></tr></table></body></html>`); w.document.close(); w.focus(); w.print(); };
  const saveBill = () => {
    if (storageMutationBlocked()) return;
    if (!canDo(role, "purchase", "add")) { setBillNotice(hi ? "आपको Supplier Bill सेव करने की अनुमति नहीं है।" : "You do not have permission to save supplier bills."); return; }
    if (!billEditingId || !billDraft || billDraft.status !== "Inwarded") return;
    const required = [billForm.gstRate, billForm.freightRate || "0", billForm.transportKm || "0", billForm.royaltyRate || "0", billForm.loadingExpense, billForm.otherExpense, billForm.tdsRate || "0", billForm.ownTruckFreight || "0"];
    if (isBlank(billForm.invoiceNo) || !isValidDateOnly(billForm.billDate) || isFutureDate(billForm.billDate) || isBlank(billForm.taxableAmount) || !isPositiveNumber(billForm.taxableAmount) || required.some(value => !isNonNegativeNumber(value)) || billValuation <= 0 || billBase <= 0 || toFiniteNumber(billForm.gstRate) > 100 || toFiniteNumber(billForm.tdsRate || "0") > 100 || required.some(value => toFiniteNumber(value) > 100000000) || billBase > 100000000 || billForm.billDate < billDraft.date) {
      setBillNotice(hi ? "Invoice No., Bill Date और मान्य taxable value / GST / expenses भरें।" : "Enter invoice number, bill date and valid taxable value, GST and expense amounts."); return;
    }
    const discountNum = Number(billForm.discount || 0);
    const roundOffNum = Number(billForm.roundOff || 0);
    if (!Number.isFinite(discountNum) || discountNum < 0 || discountNum > billBase || !Number.isFinite(roundOffNum) || Math.abs(roundOffNum) > 100000000) {
      setBillNotice(hi ? "Discount taxable से अधिक नहीं हो सकता; Round Off मान्य राशि में भरें।" : "Discount cannot exceed the taxable amount; enter a valid round-off amount."); return;
    }
    const manualGstNum = Number(billForm.gstAmount ?? 0);
    if (billForm.gstMode === "manual" && (!Number.isFinite(manualGstNum) || manualGstNum < 0 || manualGstNum > 100000000 ||
        (billForm.gstInclusive && manualGstNum > Math.max(0, billBase - discountNum) + 0.005))) {
      setBillNotice(hi ? "मैन्युअल GST राशि सही भरें। GST सहित Invoice में GST राशि कुल Invoice राशि से अधिक नहीं हो सकती।" : "Enter a valid manual GST amount. For a GST-inclusive invoice, GST cannot exceed the invoice amount.");
      return;
    }
    const bill: SupplierBill = { ...billForm, taxableAmount: billBase.toFixed(2), discount: discountNum.toFixed(2), roundOff: roundOffNum.toFixed(2), freight: computedFreight.toFixed(2), royalty: computedRoyalty.toFixed(2), invoiceNo: billForm.invoiceNo.trim(), transporterBillNo: billForm.transporterBillNo?.trim() || "", transporterName: billForm.transporterName?.trim() || "", tdsSection: billForm.tdsSection?.trim() || "", ewayBillNo: billForm.ewayBillNo?.trim() || "", notes: billForm.notes.trim(), savedAt: new Date().toISOString() };
    const alreadyPaid = (billDraft.payments || []).filter(payment => !payment.isAdvance).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
      + (billDraft.advanceAdjustments || []).filter(adjustment => !adjustment.reversedAt && !!adjustment.accountingVoucherId).reduce((sum, adjustment) => sum + (Number(adjustment.amount) || 0), 0);
    const transporterAlreadyPaid = (billDraft.transporterPayments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
    const billSummary = phase2Summary({ ...billDraft, supplierBill: bill, supplierBills: [bill, ...(billDraft.supplierBills || []).slice(1)] });
    if (billSummary.netSupplierPayable + 0.005 < alreadyPaid || billSummary.transporterPayable + 0.005 < transporterAlreadyPaid) {
      setBillNotice(hi ? "नया Bill Total पहले दर्ज भुगतान से कम नहीं हो सकता। पहले भुगतान/बिल का मिलान करें।" : "The revised bill total cannot be lower than payments already recorded. Reconcile the bill and payments first."); return;
    }
    const duplicate = hasDuplicateInvoice(drafts.flatMap(row => draftBills(row).map((item, idx) => ({ id: `${row.id}:${idx}`, supplier: row.supplier, invoiceNo: item.invoiceNo }))), billEditingId ? `${billEditingId}:0` : "__new__", billDraft.supplier, billForm.invoiceNo);
    if (duplicate) {
      setBillNotice(hi ? "इस सप्लायर का यही Invoice No. पहले से दर्ज है।" : "This supplier invoice number is already recorded for this supplier."); return;
    }
    if (billForm.freightMode === "transporter_bill" && computedFreight > 0 && (!billForm.transporterBillNo?.trim() || !billForm.transporterName?.trim())) { setBillNotice(hi ? "अलग Freight Bill के लिए Transporter का नाम और Bill No. दोनों जरूरी हैं।" : "Enter both the transporter name and transporter bill number for separate freight billing."); return; }
    if (billForm.freightMode === "transporter_bill" && computedFreight > 0 && hasDuplicateTransporterBill(drafts.flatMap(row => draftBills(row).map((item, idx) => ({ item, idx })).filter(({ item }) => item.freightMode === "transporter_bill").map(({ item, idx }) => ({ id: `${row.id}:${idx}`, transporterName: item.transporterName, transporterBillNo: item.transporterBillNo }))), billEditingId ? `${billEditingId}:0` : "__new__", billForm.transporterName || "", billForm.transporterBillNo || "")) { setBillNotice(hi ? "इस Transporter का यह Bill No. पहले से दर्ज है।" : "This transporter bill number is already recorded for this transporter."); return; }
    if (billValuation > 0 && Math.abs(billBase - billValuation) > 0.2 * billValuation && !window.confirm(hi ? `बिल राशि गणना मूल्य (${money(billValuation)}) से 20% से अधिक अलग है (${money(billBase - billValuation)})। फिर भी सेव करें?` : `Bill amount differs from calculated valuation (${money(billValuation)}) by more than 20% (${money(billBase - billValuation)}). Save anyway?`)) return;
    const previousBill = billDraft.supplierBill;
    const revisionTag = previousBill ? ` (revision of ${previousBill.accountingVoucherId || previousBill.invoiceNo})` : "";
    const oldSpecs = previousBill ? billVoucherSpecs(previousBill, billDraft.supplier, billDraft.id) : [];
    const reversedOld: Array<{ spec: (typeof oldSpecs)[number]; vid: string }> = [];
    let restoreFailed = false;
    const restoredPreviousBill: SupplierBill | null = previousBill ? { ...previousBill } : null;
    const restoreOld = () => {
      for (const item of [...reversedOld].reverse()) {
        const restoredId = postVoucher("JV", item.spec.party, `Restoration of ${item.spec.description} ${Date.now()}`, item.spec.amount, item.spec.mode, item.spec.date || previousBill!.billDate, item.spec.lines);
        if (!restoredId) restoreFailed = true;
        else if (restoredPreviousBill) restoredPreviousBill[item.spec.voucherField] = restoredId;
      }
      if (restoredPreviousBill) {
        restoredPreviousBill.voucherSignature = billVoucherSignature(restoredPreviousBill, billDraft.supplier, billDraft.id);
        setDrafts(old => old.map(row => row.id === billEditingId ? { ...row, supplierBill: restoredPreviousBill, supplierBills: row.supplierBills?.length ? [restoredPreviousBill, ...row.supplierBills.slice(1)] : undefined } : row));
      }
    };
    for (const spec of oldSpecs) {
      const vid = previousBill![spec.voucherField];
      if (!vid) continue;
      const reversed = reverseVoucher(spec.party, spec.description, spec.amount, spec.date || previousBill!.billDate, vid, spec.lines);
      if (!reversed) {
        restoreOld();
        setBillNotice(restoreFailed ? (hi ? "पुराने Bill का reversal सेव नहीं हुआ और reversal restore भी नहीं हो पाया — Accounting/Ledger की जाँच करें।" : "The previous bill reversal could not be saved and the reversal could not be restored — please review Accounting/Ledger.") : (hi ? "पुराने Supplier Bill का reversal सेव नहीं हुआ।" : "Could not reverse the previous supplier bill. No bill changes were made.")); return;
      }
      reversedOld.push({ spec, vid: reversed });
    }
    const newSpecs = billVoucherSpecs(bill, billDraft.supplier, billDraft.id);
    const postedNew: Array<{ spec: (typeof newSpecs)[number]; vid: string }> = [];
    for (const spec of newSpecs) {
      const vid = postVoucher("JV", spec.party, `${spec.description}${revisionTag}`, spec.amount, spec.mode, spec.date || billForm.billDate, spec.lines);
      if (!vid) {
        for (const item of [...postedNew].reverse()) { if (!reverseVoucher(item.spec.party, `${item.spec.description}${revisionTag}`, item.spec.amount, item.spec.date || billForm.billDate, item.vid, item.spec.lines)) restoreFailed = true; }
        restoreOld();
        setBillNotice(restoreFailed ? (hi ? "नया Supplier Bill पोस्ट नहीं हुआ और पुराना reversal restore भी नहीं हो पाया — Accounting/Ledger की जाँच करें।" : "The revised supplier bill could not be posted and the previous reversal could not be restored — please review Accounting/Ledger.") : (hi ? "नया Supplier Bill accounting में पोस्ट नहीं हुआ; बदलाव सेव नहीं किए गए।" : "The revised supplier bill could not be posted to accounting; bill changes were not saved.")); return;
      }
      bill[spec.voucherField] = vid;
      postedNew.push({ spec, vid });
    }
    bill.voucherSignature = billVoucherSignature(bill, billDraft.supplier, billDraft.id);
    const billCostRows = [bill, ...(billDraft.supplierBills || []).slice(1)].map(item => {
      const amounts = billStatutoryAmounts(item);
      return { taxableAfterDiscount: amounts.taxableAfterDiscount, roundOff: amounts.roundOff, freight: Number(item.freight) || 0, loadingExpense: Number(item.loadingExpense) || 0, royalty: Number(item.royalty) || 0, otherExpense: Number(item.otherExpense) || 0, ownTruckFreight: Number(item.ownTruckFreight) || 0 };
    });
    const allocation = allocatePurchaseLandedCosts(
      (billDraft.blocks || []).map(block => ({ id: block.permanentBlockId || block.id, weightTon: Number(block.weightTon) || 0 })),
      billCostRows,
      tripExpenseByPermanentBlock(billDraft),
    );
    const currentYard = readStoredRowsOrSeed("stonexa-module-blockYard-v1", (moduleDemo.blockYard?.rows ?? []).map(r => [...r]));
    const costByBlock = new Map(allocation.rows.map(item => [item.id, item.landedCost]));
    const updatedIds = new Set<string>();
    const updatedYard = currentYard.map(row => {
      const landedCost = costByBlock.get(row[0]);
      if (landedCost === undefined) return row;
      updatedIds.add(row[0]);
      return [...row.slice(0, 7), landedCost.toFixed(2), ...row.slice(8)];
    });
    if (!allocation.valid || updatedIds.size !== costByBlock.size) {
      let restoreFailed = false;
      for (const item of [...postedNew].reverse()) {
        if (!reverseVoucher(item.spec.party, item.spec.description, item.spec.amount, item.spec.date || billForm.billDate, item.vid, item.spec.lines)) restoreFailed = true;
      }
      restoreOld();
      setBillNotice(hi
        ? "Block Yard landed cost allocation अमान्य है। Accounting postings rollback किए गए; Yard records और Ledger verify करें।" + (restoreFailed ? " Accounting restoration में भी समस्या आई।" : "")
        : "Block Yard landed cost allocation is invalid. Accounting postings were rolled back; verify Yard records and Ledger." + (restoreFailed ? " Accounting restoration also reported an error." : ""));
      return;
    }
    const savedBillDraft: PurchaseDraft = {
      ...billDraft,
      supplierBill: bill,
      supplierBills: billDraft.supplierBills?.length ? [bill, ...billDraft.supplierBills.slice(1)] : undefined,
      payments: previousBill ? billDraft.payments : (billDraft.payments || []).map(payment => ({ ...payment, isAdvance: true })),
    };
    const savedDrafts = drafts.map(row => row.id === billEditingId ? savedBillDraft : row);
    try {
      commitStorageTransaction(window.localStorage, {
        [KEY]: JSON.stringify(savedDrafts),
        ["stonexa-module-blockYard-v1"]: JSON.stringify(updatedYard),
      }, "purchase.bill-and-landed-cost.save", billEditingId);
    } catch {
      let restoreFailed = false;
      for (const item of [...postedNew].reverse()) {
        if (!reverseVoucher(item.spec.party, item.spec.description, item.spec.amount, item.spec.date || billForm.billDate, item.vid, item.spec.lines)) restoreFailed = true;
      }
      restoreOld();
      setBillNotice(hi
        ? "Purchase Bill और Block Yard एक साथ सेव नहीं हुए। Accounting rollback किया गया; कृपया Ledger verify करें।" + (restoreFailed ? " Accounting restoration में भी समस्या आई।" : "")
        : "Purchase bill and Block Yard could not be committed together. Accounting was rolled back; verify the ledger." + (restoreFailed ? " Accounting restoration also reported an error." : ""));
      return;
    }
    setDrafts(savedDrafts);
    logActivity(billEditingId, "supplier bill updated");
    showSubmitSummary(savedBillDraft, [hi ? `Supplier Bill ${bill.invoiceNo} सेव हुआ` : `Supplier bill ${bill.invoiceNo} saved`, ...postedNew.map(item => `${item.vid} — ${item.spec.description}`), ...(reversedOld.length ? [hi ? `पुराने bill के ${reversedOld.length} voucher reverse हुए: ${reversedOld.map(item => item.vid).join(", ")}` : `Reversed ${reversedOld.length} voucher(s) of previous bill: ${reversedOld.map(item => item.vid).join(", ")}`] : []), (hi ? "Block Yard landed cost अपडेट हुआ" : "Block Yard landed cost updated")]);
    if (previousBill && billTotalTon > 0) { const impliedRate = billBase / billTotalTon; const negotiatedRate = Number(billDraft.rate) || 0; if (Math.abs(impliedRate - negotiatedRate) > 0.01) logActivity(billEditingId, `bill rate revised: negotiated ₹${negotiatedRate}/TON, billed ₹${impliedRate.toFixed(2)}/TON`); }
    setBillEditingId(null);
    setNotice(hi ? `Supplier Bill ${bill.invoiceNo} और Block Yard landed cost सेव हो गए।` : `Supplier bill ${bill.invoiceNo} and Block Yard landed cost saved.`);
  };
  const update = (key: keyof PurchaseForm, value: string) => setForm(old => ({ ...old, [key]: value }));
  const start = () => { setEditingId(null); setForm(emptyForm()); setBlockEntry(emptyBlock()); setBlockNotice(""); setNotice(""); setInwardExcluded([]); setOpen(true); };
  const edit = (row: PurchaseDraft) => {
    setEditingId(row.id);
    const { id: _id, status: _status, ...values } = row;
    void _id; void _status;
    setForm({ ...emptyForm(), ...values, vehicleNo: row.vehicleNo || "", blocks: Array.isArray(row.blocks) ? row.blocks.map(block => ({ ...block, weightTon: typeof block.weightTon === "string" ? block.weightTon : "" })) : [], weighmentMode: row.weighmentMode === "truck" ? "truck" : "individual", grossWeightTon: row.grossWeightTon ?? "", tareWeightTon: row.tareWeightTon ?? "" }); setBlockEntry(emptyBlock()); setBlockNotice(""); setNotice(""); setInwardExcluded([]); setOpen(true);
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (storageMutationBlocked()) return;
    const rate = Number(form.rate);
    const supplier = form.supplier.trim();
    const granite = form.granite.trim();
    if (!canDo(role, "purchase", "add")) { setNotice(hi ? "आपको Purchase Draft सेव करने की अनुमति नहीं है।" : "You do not have permission to save purchase drafts."); return; }
    const modalScope = document.querySelector(".bp-purchase-modal") ?? document;
    if (!isValidDateOnly(form.date) || isFutureDate(form.date) || !supplier || !granite || isBlank(form.rate) || !isPositiveNumber(rate) || rate > 100000000) {
      if (!isValidDateOnly(form.date) || isFutureDate(form.date)) flagInvalid(fieldByLabel(modalScope, "Purchase Date", "खरीद तारीख"));
      else if (!supplier) flagInvalid(fieldByLabel(modalScope, "Supplier", "सप्लायर"));
      else if (!granite) flagInvalid(fieldByLabel(modalScope, "Granite", "ग्रेनाइट"));
      else flagInvalid(fieldByLabel(modalScope, "Negotiated Rate"));
      setNotice(hi ? "खरीद तारीख, सप्लायर, ग्रेनाइट और मान्य Negotiated Rate भरें।" : "Enter the purchase date, supplier, granite and a valid negotiated rate."); return;
    }
    if (!isBlank(form.vehicleNo ?? "") && !isValidVehicleNo(form.vehicleNo ?? "")) { flagInvalid(fieldByLabel(modalScope, "Vehicle", "गाड़ी")); setNotice(hi ? "सही Vehicle No. भरें (जैसे RJ08 TX 4412) या खाली छोड़ें।" : "Enter a valid vehicle number (e.g. RJ08 TX 4412) or leave it blank."); return; }
    if (!form.blocks.length) { document.getElementById("bp-measurement-title")?.scrollIntoView({ behavior: "smooth", block: "start" }); flagInvalid(fieldByLabel(modalScope, "Length", "लंबाई")); setNotice(hi ? "कम से कम एक ब्लॉक जोड़ें।" : "Add at least one block."); return; }
    const hasAnyWeighment = form.blocks.some(block => block.weightTon.trim()) || form.grossWeightTon.trim() || form.tareWeightTon.trim();
    if (hasAnyWeighment) {
      if (!form.blocks.length || form.blocks.some(block => !isPositiveNumber(block.weightTon))) {
        const badWeight = modalScope.querySelectorAll('[aria-label^="Weight for"]')[form.blocks.findIndex(block => !isPositiveNumber(block.weightTon))];
        if (badWeight) flagInvalid(badWeight as HTMLElement); else flagInvalid(fieldByLabel(modalScope, "Block Weight", "ब्लॉक वजन"));
        setNotice(hi ? "हर ब्लॉक का मान्य वजन TON में दर्ज करें।" : "Enter a valid TON weight for every block."); return;
      }
      if (form.weighmentMode === "truck" && (isBlank(form.grossWeightTon) || isBlank(form.tareWeightTon) || !isFiniteNumber(truckNet) || !isPositiveNumber(form.grossWeightTon) || !isNonNegativeNumber(form.tareWeightTon) || !isPositiveNumber(truckNet) || !truckCheck.valid)) {
        flagInvalid(fieldByLabel(modalScope, isBlank(form.grossWeightTon) ? "Gross Weight" : isBlank(form.tareWeightTon) ? "Tare Weight" : "Gross Weight"));
        setNotice(hi ? "Truck Net Weight (Gross − Tare) और Block Allocation का मिलान 0.01 TON के भीतर होना चाहिए।" : "Truck net weight (gross − tare) must reconcile with block allocations within 0.01 TON."); return;
      }
    }
    if (form.blocks.some(block => ![block.length, block.width, block.height].every(value => isPositiveNumber(value) && toFiniteNumber(value) <= 500) || (block.weightTon.trim() !== "" && (!isPositiveNumber(block.weightTon) || toFiniteNumber(block.weightTon) > 10000)))) { document.getElementById("bp-measurement-title")?.scrollIntoView({ behavior: "smooth", block: "start" }); setNotice(hi ? "ब्लॉक माप 0 से 500 ft के बीच और वजन 10000 TON तक होना चाहिए।" : "Block dimensions must be above 0 and up to 500 ft, and block weight up to 10000 TON."); return; }
    if (hasDuplicateIds(form.blocks.map(block => block.id))) {
      setNotice(hi ? "ब्लॉक की Temporary ID दोहराई गई है।" : "Duplicate temporary block IDs detected."); return;
    }
    const normalized: PurchaseForm = { ...form, blocks: form.blocks, supplier: canonicalMasterName(sanitizeText(supplier)), granite: canonicalGranite(sanitizeText(granite)), negotiatedBy: sanitizeText(form.negotiatedBy), notes: sanitizeText(form.notes), rate: String(rate) };
    if (editingId) {
      const existingRow = drafts.find(row => row.id === editingId);
      if (existingRow?.blocks?.some(block => block.permanentBlockId)) { setNotice(hi ? "Inward हो चुके ब्लॉक वाली खरीद edit नहीं हो सकती; Block Yard रिकॉर्ड पहले से पोस्ट हैं।" : "A purchase with inwarded blocks cannot be edited; Block Yard rows are already posted."); return; }
      setDrafts(old => old.map(row => row.id === editingId ? { ...row, ...normalized } : row));
      logActivity(editingId, "updated");
      showSubmitSummary({ ...existingRow, ...normalized } as PurchaseDraft, [hi ? `Purchase Draft ${editingId} अपडेट हुआ` : `Purchase Draft ${editingId} updated`]);
      setNotice(hi ? `ड्राफ्ट ${editingId} अपडेट हुआ।` : `Draft ${editingId} updated.`);
    } else {
      const id = nextPurchaseId(drafts, Number(form.date.slice(0, 4)) || undefined);
      if (drafts.some(row => row.id.toLocaleLowerCase() === id.toLocaleLowerCase())) {
        setNotice(hi ? "Purchase ID पहले से मौजूद है। रिकॉर्ड जाँचें।" : "Purchase ID already exists. Review the stored records."); return;
      }
      setDrafts(old => [{ id, ...normalized, status: "Draft" }, ...old]);
      logActivity(id, "created");
      showSubmitSummary({ id, ...normalized, status: "Draft" } as PurchaseDraft, [hi ? `Purchase Draft ${id} बनाया गया` : `Purchase Draft ${id} created`, hi ? `${normalized.blocks.length} ब्लॉक दर्ज हुए` : `${normalized.blocks.length} block(s) recorded`]);
      setNotice(hi ? `ड्राफ्ट ${id} सेव हुआ।` : `Draft ${id} saved.`);
    }
    setOpen(false); setEditingId(null);
  };
  const completeInward = () => {
    if (storageMutationBlocked()) return;
    if (!canDo(role, "purchase", "approve")) {
      setNotice(hi ? "आपको Purchase Inward approve करने की अनुमति नहीं है।" : "You do not have permission to approve purchase inward.");
      return;
    }
    const existingRow = editingId ? drafts.find(row => row.id === editingId) : undefined;
    const supervisorInward = Boolean(editingId && existingRow && !canDo(role, "purchase", "add"));
    if (!editingId && !canDo(role, "purchase", "add")) { setNotice(hi ? "नया ड्राफ्ट बनाने की अनुमति नहीं है।" : "You do not have permission to create a new purchase draft."); return; }
    // Supervisor (approve-only) inwards from the stored draft; the owner path uses the editable form.
    const inwardForm: PurchaseForm = supervisorInward && existingRow ? (() => { const { id: _id, status: _status, ...values } = existingRow; void _id; void _status; return { ...emptyForm(), ...values, vehicleNo: existingRow.vehicleNo || "", blocks: existingRow.blocks || [], grossWeightTon: existingRow.grossWeightTon ?? "", tareWeightTon: existingRow.tareWeightTon ?? "" }; })() : form;
    const storedById = new Map((existingRow?.blocks || []).map(block => [block.id, block]));
    const alreadyInwardedIds = new Set((existingRow?.blocks || []).filter(block => block.permanentBlockId).map(block => block.id));
    const selectedBlocks = inwardForm.blocks.filter(block => !alreadyInwardedIds.has(block.id) && !inwardExcluded.includes(block.id));
    const rate = Number(inwardForm.rate);
    if (!isValidDateOnly(inwardForm.date) || isFutureDate(inwardForm.date) || isBlank(inwardForm.supplier) || isBlank(inwardForm.granite) || isBlank(inwardForm.rate) || !isPositiveNumber(rate) || rate > 100000000) {
      setNotice(hi ? "Inward से पहले खरीद की सभी अनिवार्य जानकारी और दर भरें।" : "Complete all required purchase details and a valid rate before inward."); return;
    }
    if (existingRow?.status === "Inwarded") {
      setNotice(hi ? "यह खरीद पहले ही inward हो चुकी है।" : "This purchase has already been inwarded."); return;
    }
    if (selectedBlocks.length === 0) {
      setNotice(hi ? "Inward के लिए कम से कम एक ब्लॉक चुनें।" : "Select at least one block to inward."); return;
    }
    if (selectedBlocks.some(block => /reject|hold/i.test(block.quality))) {
      setNotice(hi ? "Reject / Hold गुणवत्ता वाले ब्लॉक inward नहीं हो सकते। उन्हें हटाकर या गुणवत्ता बदलकर फिर प्रयास करें।" : "Blocks with Reject / Hold quality cannot be inwarded. Remove them or change the quality and try again."); return;
    }
    if (selectedBlocks.some(block => ![block.length, block.width, block.height].every(value => isPositiveNumber(value) && toFiniteNumber(value) <= 500) || !isPositiveNumber(block.weightTon) || toFiniteNumber(block.weightTon) > 10000)) {
      setNotice(hi ? "Inward के लिए चुने गए हर ब्लॉक का माप और मान्य वजन TON में आवश्यक है।" : "Every selected block must have dimensions and a valid weight in TON before inward."); return;
    }
    const inwardTruckCheck = truckWeighment(Number(inwardForm.grossWeightTon), Number(inwardForm.tareWeightTon), inwardForm.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0));
    if (inwardForm.weighmentMode === "truck" && (isBlank(inwardForm.grossWeightTon) || isBlank(inwardForm.tareWeightTon) || !isFiniteNumber(inwardTruckCheck.netTon) || !isPositiveNumber(inwardForm.grossWeightTon) || !isNonNegativeNumber(inwardForm.tareWeightTon) || !isPositiveNumber(inwardTruckCheck.netTon) || !inwardTruckCheck.valid)) {
      setNotice(hi ? "Truck Net Weight और Block Allocation का मिलान 0.01 TON के भीतर करें।" : "Reconcile truck net weight and block allocations within 0.01 TON."); return;
    }
    if (hasDuplicateIds(inwardForm.blocks.map(block => block.id))) {
      setNotice(hi ? "Duplicate Temporary Block ID के कारण inward रोक दिया गया।" : "Inward stopped because duplicate temporary block IDs were found."); return;
    }
    const purchaseId = editingId || nextPurchaseId(drafts, Number(inwardForm.date.slice(0, 4)) || undefined);
    const existing = drafts.find(row => row.id === purchaseId);
    const reserved: string[] = [];
    const inwardedAt = new Date().toISOString();
    const freshById = new Map<string, BlockMeasurement>();
    for (const block of selectedBlocks) {
      const permanentBlockId = block.permanentBlockId || nextBlockId(drafts, reserved, Number(inwardForm.date.slice(0, 4)) || undefined);
      reserved.push(permanentBlockId);
      freshById.set(block.id, { ...block, permanentBlockId, inwardedAt });
    }
    const freshBlocks = [...freshById.values()];
    const blocks = inwardForm.blocks.map(block => freshById.get(block.id) || storedById.get(block.id) || block);
    const issuedIds = drafts.filter(row => row.id !== purchaseId).flatMap(row => row.blocks.map(block => block.permanentBlockId).filter((id): id is string => !!id));
    const proposedIds = freshBlocks.map(block => block.permanentBlockId).filter((id): id is string => !!id);
    if (hasDuplicatePermanentBlockIds(proposedIds) || proposedIds.some(id => issuedIds.some(issued => issued.toLocaleLowerCase() === id.toLocaleLowerCase()))) {
      setNotice(hi ? "Duplicate Permanent Block ID मिला। Inward रोक दिया गया है; रिकॉर्ड जाँचें।" : "Duplicate permanent Block ID detected. Inward was stopped; review the records."); return;
    }
    const allInwarded = blocks.every(block => !!block.permanentBlockId);
    const normalized: PurchaseDraft = { id: purchaseId, ...inwardForm, supplier: sanitizeText(inwardForm.supplier), granite: sanitizeText(inwardForm.granite), negotiatedBy: sanitizeText(inwardForm.negotiatedBy), notes: sanitizeText(inwardForm.notes), rate: String(rate), blocks, status: allInwarded ? "Inwarded" : "Draft" };
    const yardKey = "stonexa-module-blockYard-v1";
    const yardRows = readStoredRowsOrSeed(yardKey, (moduleDemo.blockYard?.rows ?? []).map(r => [...r]));
    if (freshBlocks.some(block => yardRows.some(row => row[0] === block.permanentBlockId))) {
      setNotice(hi ? "एक या अधिक Permanent Block ID पहले से Block Yard में मौजूद हैं। Inward रोक दिया गया।" : "One or more permanent block IDs already exist in Block Yard. Inward was stopped."); return;
    }
    const newYardRows = freshBlocks.reduce((rows, block) => {
      const blockWeight = Number(block.weightTon) || 0;
      const blockCost = blockWeight * rate;
      const dimensions = `${block.length} × ${block.width} × ${block.height} ft`;
      const yardRow = [block.permanentBlockId || block.id, normalized.granite, dimensions, `${blockWeight.toFixed(3)} TON`, "Yard A · Bay 01", "Available", normalized.supplier, money(blockCost)];
      return upsertRowById(rows, yardRow);
    }, yardRows);
    const nextDrafts = existing ? drafts.map(row => row.id === purchaseId ? normalized : row) : [normalized, ...drafts];
    try {
      commitInventoryMovementsWithChanges(window.localStorage, {
        [yardKey]: JSON.stringify(newYardRows),
        [KEY]: JSON.stringify(nextDrafts),
      }, freshBlocks.map(block => ({
        sourceId: purchaseId,
        itemId: block.permanentBlockId || block.id,
        movement: "IN" as const,
        quantity: Number(block.weightTon),
        unit: "TON",
        to: "Yard A · Bay 01",
        reason: "Purchase inward",
      })));
    } catch {
      setNotice(hi
        ? "Purchase, Block Yard और Inventory Movement एक साथ सेव नहीं हुए। Inward पूरा नहीं किया गया; रिकॉर्ड की जाँच करें।"
        : "Purchase, Block Yard and Inventory Movement could not be saved together. Inward was not completed; review the records.");
      return;
    }
    setDrafts(nextDrafts);
    logActivity(purchaseId, allInwarded ? "inwarded and posted to Block Yard" : `partially inwarded (${freshBlocks.length} of ${blocks.length} blocks) and posted to Block Yard`);
    showSubmitSummary(normalized, [hi ? `Permanent Block ID जारी हुईं: ${freshBlocks.map(block => block.permanentBlockId || block.id).join(", ")}` : `Permanent Block IDs issued: ${freshBlocks.map(block => block.permanentBlockId || block.id).join(", ")}`, hi ? `Block Yard में ${freshBlocks.length} ब्लॉक जोड़े गए` : `Block Yard: ${freshBlocks.length} block(s) added`, hi ? "Inventory Movement (IN) entries पोस्ट हुए" : "Inventory Movement (IN) entries posted"]);
    setNotice(allInwarded
      ? (hi ? `${purchaseId} का Inward पूरा हुआ। ${freshBlocks.length} ब्लॉक ID जारी हुईं।` : `${purchaseId} inward completed. ${freshBlocks.length} permanent block ID(s) assigned.`)
      : (hi ? `${purchaseId}: ${freshBlocks.length} of ${blocks.length} blocks inward हुए। खरीद अभी Draft है; बाकी ब्लॉक बाद में inward करें।` : `${purchaseId}: ${freshBlocks.length} of ${blocks.length} blocks inwarded. The purchase remains Draft; inward the rest later.`));
    setInwardExcluded([]);
    setOpen(false); setEditingId(null);
  };
  const addBlock = () => {
    const length = Number(blockEntry.length), width = Number(blockEntry.width), height = Number(blockEntry.height);
    if (isBlank(blockEntry.length) || isBlank(blockEntry.width) || isBlank(blockEntry.height) || ![length, width, height].every(v => isPositiveNumber(v) && v <= 500)) {
      const badScope = document.querySelector(".bp-purchase-modal") ?? document;
      if (!(isPositiveNumber(length) && length <= 500)) flagInvalid(fieldByLabel(badScope, "Length", "लंबाई"));
      else if (!(isPositiveNumber(width) && width <= 500)) flagInvalid(fieldByLabel(badScope, "Width", "चौड़ाई"));
      else flagInvalid(fieldByLabel(badScope, "Height", "ऊँचाई"));
      setBlockNotice(hi ? "लंबाई, चौड़ाई और ऊँचाई 0 से अधिक तथा 500 फीट तक दर्ज करें।" : "Enter valid length, width and height (greater than 0 and up to 500 ft)."); return;
    }
    if (form.blocks.some(block => block.id === blockEntry.id)) {
      setForm(old => ({ ...old, blocks: old.blocks.map(block => block.id === blockEntry.id ? blockEntry : block) }));
      setBlockNotice(hi ? "ब्लॉक माप अपडेट हुआ।" : "Block measurement updated.");
    } else {
      setForm(old => ({ ...old, blocks: [...old.blocks, blockEntry] }));
      setBlockNotice(hi ? "ब्लॉक माप जोड़ दिया गया।" : "Block measurement added.");
    }
    setBlockEntry(emptyBlock());
  };
  const editBlock = (block: BlockMeasurement) => { if (block.permanentBlockId) { setBlockNotice(hi ? "Inward हो चुका ब्लॉक edit नहीं हो सकता।" : "An inwarded block cannot be edited."); return; } setBlockEntry({ ...block }); setBlockNotice(hi ? "माप बदलकर अपडेट करें।" : "Edit the values and update the block."); };
  const removeBlock = (block: BlockMeasurement) => {
    if (block.permanentBlockId) { setBlockNotice(hi ? "Inward हो चुका ब्लॉक हटाया नहीं जा सकता।" : "An inwarded block cannot be removed."); return; }
    if (!window.confirm(hi ? "क्या यह ब्लॉक हटाना चाहते हैं?" : "Remove this block measurement?")) return;
    setForm(old => ({ ...old, blocks: old.blocks.filter(item => item.id !== block.id) }));
    if (blockEntry.id === block.id) setBlockEntry(emptyBlock());
  };
  const attachBlockPhoto = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 1024 * 1024) { setBlockNotice(hi ? "केवल 1 MB तक की image चुनें।" : "Choose an image up to 1 MB."); return; }
    const reader = new FileReader();
    reader.onload = () => setBlockEntry(old => ({ ...old, photoName: file.name, photoDataUrl: String(reader.result || "") }));
    reader.onerror = () => setBlockNotice(hi ? "फोटो पढ़ी नहीं जा सकी।" : "Could not read the photo.");
    reader.readAsDataURL(file);
  };
  const openDocuments = (row: PurchaseDraft) => { setDocDraftId(row.id); setDocNotice(""); };
  const attachDocument = (file?: File) => {
    if (storageMutationBlocked()) return;
    if (!file || !docDraftId) return;
    const isImage = file.type.startsWith("image/");
    if ((!isImage && file.type !== "application/pdf") || file.size > 1024 * 1024) { setDocNotice(hi ? "केवल 1 MB तक की image या PDF चुनें।" : "Choose an image or PDF up to 1 MB."); return; }
    const kind = docKind;
    const reader = new FileReader();
    reader.onload = () => {
      if (storageMutationBlocked()) return;
      const doc: PurchaseDocument = { id: `DOC-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 100000)}`, kind, name: file.name, dataUrl: String(reader.result || ""), sizeKb: Math.round(file.size / 1024), at: new Date().toISOString() };
      setDrafts(old => old.map(row => row.id === docDraftId ? { ...row, documents: [...(row.documents || []), doc] } : row));
      logActivity(docDraftId, `document attached (${kind}): ${file.name}`);
      setDocNotice(hi ? "दस्तावेज़ जुड़ गया।" : "Document attached.");
    };
    reader.onerror = () => setDocNotice(hi ? "फाइल पढ़ी नहीं जा सकी।" : "Could not read the file.");
    reader.readAsDataURL(file);
  };
  const removeDocument = (doc: PurchaseDocument) => {
    if (storageMutationBlocked()) return;
    if (!docDraftId || !canDo(role, "purchase", "add")) { setDocNotice(hi ? "दस्तावेज़ हटाने की अनुमति नहीं है।" : "You do not have permission to remove documents."); return; }
    if (!window.confirm(hi ? `दस्तावेज़ "${doc.name}" हटाएँ?` : `Remove document "${doc.name}"?`)) return;
    setDrafts(old => old.map(row => row.id === docDraftId ? { ...row, documents: (row.documents || []).filter(item => item.id !== doc.id) } : row));
    logActivity(docDraftId, `document removed (${doc.kind}): ${doc.name}`);
    setDocNotice(hi ? "दस्तावेज़ हट गया।" : "Document removed.");
  };
  const remove = (row: PurchaseDraft) => {
    if (storageMutationBlocked()) return;
    if (row.status !== "Draft" || !canDo(role, "purchase", "delete")) {
      setNotice(hi ? "केवल अनुमति प्राप्त Draft हटाया जा सकता है। Inwarded खरीद सुरक्षित रखी गई है।" : "Only an authorized draft can be deleted. Inwarded purchases are protected."); return;
    }
    if ((row.blocks || []).some(block => block.permanentBlockId)) { setNotice(hi ? "आंशिक inward वाली खरीद हटाई नहीं जा सकती; Block Yard रिकॉर्ड मौजूद हैं।" : "A partially inwarded purchase cannot be deleted; Block Yard rows exist."); return; }
    if (!window.confirm(hi ? `क्या आप ${row.id} ड्राफ्ट हटाना चाहते हैं?` : `Delete purchase draft ${row.id}?`)) return;
    setDrafts(old => old.filter(item => item.id !== row.id));
    logActivity(row.id, "deleted");
    setNotice(hi ? `ड्राफ्ट ${row.id} हटाया गया।` : `Draft ${row.id} deleted.`);
  };

  const savePhase2 = (rawNext: unknown) => {
    if (storageMutationBlocked()) return;
    if (!phase2Draft) return;
    const next = rawNext as PurchaseDraft;
    const plan = planPhase2Vouchers(phase2Draft, next);
    const stamped: PurchaseDraft = { ...next, supplierBills: (next.supplierBills || []).map(bill => ({ ...bill })), ...(next.supplierBill ? { supplierBill: { ...next.supplierBill } } : {}), purchaseReturns: (next.purchaseReturns || []).map(ret => ({ ...ret })), supplierNotes: (next.supplierNotes || []).map(note => ({ ...note })) };
    const executed: Array<{ action: Phase2VoucherAction; voucherId: string }> = [];
    const rollback = () => {
      let restoreFailed = false;
      const restored: Array<{ action: Phase2VoucherAction; voucherId: string }> = [];
      for (let i = executed.length - 1; i >= 0; i--) {
        const done = executed[i];
        const date = done.action.date || next.date || "";
        if (done.action.action === "post") {
          if (!reverseVoucher(done.action.party, done.action.description, done.action.amount, date, done.voucherId, done.action.lines)) restoreFailed = true;
        } else {
          const voucherId = postVoucher("JV", done.action.party, `Restoration of ${done.action.description} ${Date.now()}`, done.action.amount, done.action.mode, date, done.action.lines);
          if (!voucherId) restoreFailed = true;
          else restored.push({ action: done.action, voucherId });
        }
      }
      if (restored.length) {
        const restoredDraft: PurchaseDraft = {
          ...phase2Draft,
          supplierBills: (phase2Draft.supplierBills || []).map(bill => ({ ...bill })),
          ...(phase2Draft.supplierBill ? { supplierBill: { ...phase2Draft.supplierBill } } : {}),
          purchaseReturns: (phase2Draft.purchaseReturns || []).map(ret => ({ ...ret })),
          supplierNotes: (phase2Draft.supplierNotes || []).map(note => ({ ...note })),
        };
        for (const item of restored) {
          const action = item.action;
          if (action.refKey.startsWith("bill:")) {
            const invoiceKey = action.refKey.slice(5);
            Object.assign(restoredDraft, setDraftBillVoucherReference(restoredDraft, invoiceKey, action.voucherField, item.voucherId));
            const bill = draftBills(restoredDraft).find(row => (row.invoiceNo || "").trim().toLocaleLowerCase() === invoiceKey);
            if (bill) Object.assign(restoredDraft, setDraftBillVoucherReference(restoredDraft, invoiceKey, "voucherSignature", billVoucherSignature(bill, restoredDraft.supplier || "", restoredDraft.id || "")));
          } else if (action.refKey.startsWith("return:")) {
            const ret = (restoredDraft.purchaseReturns || []).find(row => row.id === action.refKey.slice(7));
            if (ret) ret.accountingVoucherId = item.voucherId;
          } else if (action.refKey.startsWith("note:")) {
            const note = (restoredDraft.supplierNotes || []).find(row => row.id === action.refKey.slice(5));
            if (note) note.accountingVoucherId = item.voucherId;
          }
        }
        const restoredRows = drafts.map(row => row.id === phase2Draft.id ? restoredDraft : row);
        try {
          commitStorageTransaction(window.localStorage, { [KEY]: JSON.stringify(restoredRows) }, "purchase.phase2.rollback.restore-voucher-refs", phase2Draft.id);
          setDrafts(restoredRows);
        } catch { restoreFailed = true; }
      }
      return restoreFailed;
    };
    const failNotice = (restoreFailed: boolean) => setNotice((hi ? "बिल व ट्रिप बदलाव Accounting से मेल नहीं खा सके — कोई बदलाव सेव नहीं हुआ।" : "Bills & Trips changes could not be matched to Accounting — nothing was saved.") + (restoreFailed ? (hi ? " कृपया Accounting/Ledger की जाँच करें।" : " Please review Accounting/Ledger.") : ""));
    for (const action of plan) {
      const date = action.date || next.date || "";
      if (action.action === "post") {
        const vid = postVoucher("JV", action.party, action.description, action.amount, action.mode, date, action.lines);
        if (!vid) { failNotice(rollback()); return; }
        executed.push({ action, voucherId: vid });
        if (action.refKey.startsWith("bill:")) Object.assign(stamped, setDraftBillVoucherReference(stamped, action.refKey.slice(5), action.voucherField, vid));
        else if (action.refKey.startsWith("return:")) { const target = (stamped.purchaseReturns || []).find(ret => ret.id === action.refKey.slice(7)); if (target) target.accountingVoucherId = vid; }
        else if (action.refKey.startsWith("note:")) { const target = (stamped.supplierNotes || []).find(note => note.id === action.refKey.slice(5)); if (target) target.accountingVoucherId = vid; }
      } else {
        const rv = reverseVoucher(action.party, action.description, action.amount, date, action.existingVoucherId, action.lines);
        if (!rv) { failNotice(rollback()); return; }
        executed.push({ action, voucherId: rv });
        if (action.refKey.startsWith("bill:")) {
          Object.assign(stamped, clearDraftBillVoucherReferences(stamped, action.refKey.slice(5)));
        } else if (action.refKey.startsWith("return:")) {
          const target = (stamped.purchaseReturns || []).find(ret => ret.id === action.refKey.slice(7));
          if (target) delete target.accountingVoucherId;
        } else if (action.refKey.startsWith("note:")) {
          const target = (stamped.supplierNotes || []).find(note => note.id === action.refKey.slice(5));
          if (target) delete target.accountingVoucherId;
        }
      }
    }
    const supplier = (next.supplier || phase2Draft.supplier || "Unknown supplier").trim() || "Unknown supplier";
    for (const bill of draftBills(stamped)) {
      const specs = billVoucherSpecs(bill, supplier, next.id || "");
      if (specs.length && specs.every(spec => bill[spec.voucherField])) {
        Object.assign(stamped, setDraftBillVoucherReference(stamped, bill.invoiceNo || "", "voucherSignature", billVoucherSignature(bill, supplier, next.id || "")));
      }
    }
    if (stamped.supplierBills?.length) stamped.supplierBill = { ...stamped.supplierBills[0] };
    const yardRowsNow = readStoredRowsOrSeed("stonexa-module-blockYard-v1", (moduleDemo.blockYard?.rows ?? []).map(r => [...r]));
    const blockByDraftId = new Map((stamped.blocks || []).map(block => [block.id, block.permanentBlockId || block.id]));
    const returnedTonByPerm = new Map<string, number>();
    for (const ret of stamped.purchaseReturns || []) {
      const permanentId = blockByDraftId.get(ret.blockId || "");
      if (permanentId) returnedTonByPerm.set(permanentId, (returnedTonByPerm.get(permanentId) || 0) + (Number(ret.weightTon) || 0));
    }
    const previouslyReturnedPerms = new Set((phase2Draft.purchaseReturns || []).map(ret => blockByDraftId.get(ret.blockId || "")).filter((id): id is string => !!id));
    let nextInventoryMovements: InventoryMovement[];
    try {
      const currentMovements = readInventoryMovements(window.localStorage);
      const plannedReturns = planPurchaseReturnInventoryMovements(
        currentMovements,
        next.id,
        phase2Draft.purchaseReturns || [],
        stamped.purchaseReturns || [],
        blockByDraftId,
      );
      stamped.purchaseReturns = plannedReturns.returns;
      nextInventoryMovements = plannedReturns.movements;
    } catch {
      const restoreFailed = rollback();
      failNotice(restoreFailed);
      setNotice(hi
        ? "Purchase return inventory movement तैयार नहीं हुआ। Accounting rollback किया गया; stock movement records जाँचें।"
        : "Purchase return inventory movement could not be prepared. Accounting was rolled back; review stock movement records.");
      return;
    }
    const phase2Bills = draftBills(stamped);
    const landedAllocation = phase2Bills.length ? allocatePurchaseLandedCosts(
      (stamped.blocks || []).map(block => ({ id: block.permanentBlockId || block.id, weightTon: Number(block.weightTon) || 0 })),
      phase2Bills.map(bill => {
        const amounts = billStatutoryAmounts(bill);
        return {
          taxableAfterDiscount: amounts.taxableAfterDiscount,
          freight: Number(bill.freight) || 0,
          loadingExpense: Number(bill.loadingExpense) || 0,
          royalty: Number(bill.royalty) || 0,
          otherExpense: Number(bill.otherExpense) || 0,
          ownTruckFreight: Number(bill.ownTruckFreight) || 0,
        };
      }),
      tripExpenseByPermanentBlock(stamped),
    ) : null;
    if (landedAllocation && !landedAllocation.valid) {
      const restoreFailed = rollback();
      failNotice(restoreFailed);
      return;
    }
    const costByBlock = new Map((landedAllocation?.rows || []).map(item => [item.id, item.landedCost]));
    const updatedIds = new Set<string>();
    let yardChanged = false;
    const updatedYardRows = yardRowsNow.map(row => {
      const copy = [...row];
      let changed = false;
      const landedCost = costByBlock.get(row[0]);
      if (landedCost !== undefined) {
        updatedIds.add(row[0]);
        if (Number(row[7]) !== landedCost) { copy[7] = landedCost.toFixed(2); changed = true; }
      }
      const returnedTon = returnedTonByPerm.get(row[0]) || 0;
      const blockWeight = (stamped.blocks || []).reduce((sum, block) => (block.permanentBlockId || block.id) === row[0] ? Number(block.weightTon) || 0 : sum, 0);
      const targetStatus = returnedTon >= blockWeight - 0.001 && returnedTon > 0
        ? "Returned"
        : returnedTon > 0
          ? "Partially Returned"
          : previouslyReturnedPerms.has(row[0]) && (row[5] === "Returned" || row[5] === "Partially Returned")
            ? "Available"
            : row[5];
      if (targetStatus !== row[5]) { copy[5] = targetStatus; changed = true; }
      if (changed) yardChanged = true;
      return changed ? copy : row;
    });
    if (landedAllocation && updatedIds.size !== costByBlock.size) {
      const restoreFailed = rollback();
      failNotice(restoreFailed);
      setNotice(hi
        ? "Block Yard में सभी blocks नहीं मिले। Accounting rollback किया गया; Yard और Ledger verify करें।"
        : "Not all purchase blocks were found in Block Yard. Accounting was rolled back; verify Yard and Ledger.");
      return;
    }
    const savedPhase2Draft = {
      ...phase2Draft,
      ...stamped,
      supplierBill: (next.supplierBills?.length ? stamped.supplierBills?.[0] : (next.supplierBills ? undefined : phase2Draft.supplierBill)) as SupplierBill | undefined,
    } as PurchaseDraft;
    const savedDrafts = drafts.map(row => row.id === phase2Draft.id ? savedPhase2Draft : row);
    const changes: Record<string, string> = { [KEY]: JSON.stringify(savedDrafts) };
    if (landedAllocation || yardChanged) changes["stonexa-module-blockYard-v1"] = JSON.stringify(updatedYardRows);
    if (JSON.stringify(nextInventoryMovements) !== JSON.stringify(readInventoryMovements(window.localStorage))) changes["stonexa-inventory-movements-v1"] = JSON.stringify(nextInventoryMovements);
    try {
      commitStorageTransaction(window.localStorage, changes, "purchase.phase2-and-landed-cost.save", phase2Draft.id);
    } catch {
      const restoreFailed = rollback();
      failNotice(restoreFailed);
      setNotice(hi
        ? "बिल व ट्रिप और Block Yard बदलाव एक साथ सेव नहीं हुए। Accounting rollback किया गया; Yard और Ledger verify करें।"
        : "Bills & Trips and Block Yard changes could not be committed together. Accounting was rolled back; verify Yard and Ledger.");
      return;
    }
    setDrafts(savedDrafts);
    logActivity(phase2Draft.id, "updated");
    { const postedVids = executed.filter(item => item.action.action === "post").map(item => item.voucherId); const reversedVids = executed.filter(item => item.action.action !== "post").map(item => item.voucherId); showSubmitSummary(stamped, [...(postedVids.length ? [(hi ? "नए voucher पोस्ट हुए: " : "New vouchers posted: ") + postedVids.join(", ")] : []), ...(reversedVids.length ? [(hi ? "पुराने voucher reverse हुए: " : "Previous vouchers reversed: ") + reversedVids.join(", ")] : []), ...(postedVids.length || reversedVids.length ? [] : [hi ? "कोई voucher बदलाव नहीं (केवल रिकॉर्ड अपडेट)" : "No voucher change (records only)"])]); }
    setNotice(hi ? "बिल व ट्रिप रिकॉर्ड सेव हो गए।" : "Bills & Trips records saved.");
  };
  const inwardBlocks = form.blocks.filter(b => !inwardExcluded.includes(b.id));
  const inwardReady = !isBlank(form.date) && !isFutureDate(form.date) && !isBlank(form.supplier) && !isBlank(form.granite) && isValidDateOnly(form.date) && !isBlank(form.rate) && isPositiveNumber(form.rate) && toFiniteNumber(form.rate) <= 100000000 && inwardBlocks.length > 0 && inwardBlocks.every(b => [b.length, b.width, b.height].every(v => isPositiveNumber(v) && toFiniteNumber(v) <= 500) && isPositiveNumber(b.weightTon) && toFiniteNumber(b.weightTon) <= 10000) && (form.weighmentMode !== "truck" || truckCheck.valid);
  const stepDone: Record<string, boolean> = {
    "bp-basics-title": isValidDateOnly(form.date) && !isFutureDate(form.date) && !!form.supplier.trim() && !!form.granite.trim() && isPositiveNumber(form.rate),
    "bp-measurement-title": form.blocks.length > 0,
    "bp-weighment-title": form.blocks.length > 0 && form.blocks.every(b => isPositiveNumber(b.weightTon)) && (form.weighmentMode !== "truck" || truckCheck.valid),
    "bp-valuation-title": form.blocks.length > 0 && isPositiveNumber(form.rate) && form.blocks.every(b => isPositiveNumber(b.weightTon)),
    "bp-inward-title": form.blocks.some(b => !!b.permanentBlockId)
  };
  const reloadLatest = () => {
    try {
      const rows = readDrafts();
      const raw = localStorage.getItem(KEY);
      setDroppedCount(droppedDraftCount);
      if (droppedDraftCount > 0) {
        setStorageWarning(true);
        setNotice(hi ? "कुछ purchase records अभी भी invalid हैं। .corrupt-backup recover करें; overwrite रोका गया है।" : "Some purchase records are still invalid. Recover the .corrupt-backup data; overwrite remains paused.");
        return;
      }
      setDrafts(rows);
      setStorageBaseline(raw);
      setStorageWarning(false);
      setStorageConflict(false);
      setNotice(hi ? "Latest purchase data reload हुआ। इस tab के unsaved बदलाव हट गए।" : "Latest purchase data reloaded. Unsaved changes in this tab were discarded.");
    } catch {
      setStorageWarning(true);
      setNotice(hi ? "Latest purchase data पढ़ा नहीं जा सका। Backup सुरक्षित रखा गया है।" : "Latest purchase data could not be read. The backup has been preserved.");
    }
  };
  return <div className="module-workspace block-purchase-workspace">
    <div className="purchase-tab-head"><div><h2>{hi ? "ब्लॉक खरीद" : "Block Purchase"}</h2><p>{hi ? "TON आधारित खरीद, पहले माप और Negotiated Rate के अनुसार खरीद ड्राफ्ट बनाएँ।" : "Create purchase drafts for TON-based buying, pre-purchase measurement and negotiated rates."}</p></div><button className="primary-btn" type="button" onClick={start} disabled={!canDo(role, "purchase", "add")}><Plus size={16}/>{hi ? "नई खरीद" : "New Purchase"}</button></div>
    {storageWarning && <div className="module-notice" role="alert"><CircleAlert size={16}/>{hi ? "Purchase data सुरक्षित रूप से पढ़ा/सेव नहीं हो पाया। Automatic overwrite रोका गया है; .corrupt-backup recover करें या storage ठीक करके reload करें।" : "Purchase data could not be read or saved safely. Automatic overwrite is paused; recover the .corrupt-backup data or repair storage and reload."}</div>}
    {droppedCount > 0 && <div className="module-notice" role="alert"><CircleAlert size={16}/>{hi ? `${droppedCount} सहेजा गया रिकॉर्ड लोड नहीं हुआ। Original data .corrupt-backup में सुरक्षित है; automatic overwrite बंद है।` : `${droppedCount} saved record(s) could not be loaded. Original data is preserved in .corrupt-backup; automatic overwrite is paused.`}</div>}
    {notice && <div className="module-notice" role="status">{notice}</div>}
    <section className="panel module-records"><div className="module-records-head"><div><h2>Purchase Draft Register</h2><p>{hi ? "इस चरण में खरीद और Negotiation विवरण सेव होते हैं।" : "Purchase and negotiation details are saved in this step."}</p></div><label className="block-purchase-search"><Search size={15}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder={hi ? "खोजें..." : "Search drafts"} aria-label={hi ? "ड्राफ्ट खोजें" : "Search purchase drafts"}/></label><label className="bp-status-filter"><span>{hi ? "स्थिति" : "Status"}</span><select value={reportStatus} onChange={e => setReportStatus(e.target.value as "All" | "Draft" | "Inwarded")} aria-label={hi ? "स्थिति फ़िल्टर" : "Status filter"}><option value="All">{hi ? "सभी" : "All statuses"}</option><option value="Draft">Draft</option><option value="Inwarded">Inwarded</option></select></label></div>
      <div className="module-table-wrap"><table className="module-table bp-register-table"><thead><tr>{(hi ? ["Purchase No.","तारीख","सप्लायर","ग्रेनाइट","रेट (₹/TON)","ब्लॉक","लोकेशन","स्थिति","Paid","Outstanding","एक्शन"] : ["Purchase No.","Date","Supplier","Granite","Rate (₹/TON)","Blocks","Location","Status","Paid","Outstanding","Actions"]).map((col, index) => <th key={col} className={index === 4 || index === 5 || index === 8 || index === 9 ? "bp-num" : undefined}>{col}</th>)}</tr></thead><tbody>
        {filteredDrafts.map(row => <tr key={row.id}><td>{row.id}</td><td>{formatDate(row.date)}</td><td>{row.supplier}</td><td>{canonicalGranite(row.granite)}</td><td className="bp-num">₹{Number(row.rate).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td><td className="bp-num">{row.blocks?.length ?? 0}</td><td>{row.location}</td><td><span className={`module-status-pill ${row.supplierBill ? "is-positive" : "is-progress"}`}>{row.status === "Draft" ? (hi ? "ड्राफ्ट" : "Draft") : row.supplierBill ? (hi ? "Inwarded · Bill सेव" : "Inwarded · Bill saved") : (hi ? "Inwarded · Bill बाकी" : "Inwarded · Bill pending")}</span></td><td className="bp-num">₹{(row.payments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td><td className="bp-num">{(() => { const summary = phase2Summary(row); return <>₹{summary.supplierOutstanding.toLocaleString("en-IN", { maximumFractionDigits: 2 })}{summary.supplierCredit > 0 && <span className="bp-row-sub">Supplier credit ₹{summary.supplierCredit.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>}{summary.transporterOutstanding > 0 && <span className="bp-row-sub">Transporter outstanding ₹{summary.transporterOutstanding.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>}</>; })()}</td><td><div className="block-purchase-row-actions">{canDo(role, "purchase", "add") && <button className="text-link" type="button" onClick={() => openDocuments(row)} aria-label={`${hi ? "दस्तावेज़" : "Documents"} ${row.id}`}>{hi ? "दस्तावेज़" : "Documents"} ({(row.documents || []).length})</button>}{row.status === "Inwarded" && canDo(role, "purchase", "add") && <><button className="text-link" type="button" onClick={() => openBill(row)}><Pencil size={14}/>{hi ? "Bill" : "Bill"}</button><button className="text-link" type="button" onClick={() => openPayments(row)}>{hi ? (row.supplierBill ? "भुगतान" : "Advance / भुगतान") : (row.supplierBill ? "Payments" : "Advance / Payments")}</button></>}{row.status === "Inwarded" && (canDo(role, "purchase", "add") || canDo(role, "purchase", "approve")) && <button className="text-link" type="button" onClick={() => setPhase2Id(row.id)}>{hi ? "बिल व ट्रिप" : "Bills & Trips"}</button>}{row.status === "Draft" && !(row.blocks || []).some(block => block.permanentBlockId) && (canDo(role, "purchase", "add") || canDo(role, "purchase", "approve")) && <button className="text-link" type="button" onClick={() => edit(row)} aria-label={`${hi ? "संपादित करें" : "Edit"} ${row.id}`}><Pencil size={14}/>{hi ? "संपादित" : "Edit"}</button>}{row.status === "Draft" && !(row.blocks || []).some(block => block.permanentBlockId) && canDo(role, "purchase", "delete") && <button className="text-link danger-link" type="button" onClick={() => remove(row)} aria-label={`${hi ? "हटाएँ" : "Delete"} ${row.id}`}><Trash2 size={14}/>{hi ? "हटाएँ" : "Delete"}</button>}</div></td></tr>)}
        {filteredDrafts.length === 0 && <tr><td colSpan={11} className="module-no-results">{drafts.length === 0 ? (hi ? "अभी कोई खरीद ड्राफ्ट नहीं है। नई खरीद से शुरुआत करें।" : "No purchase drafts yet. Start with New Purchase.") : (hi ? "आपकी खोज या स्थिति फ़िल्टर से कोई ड्राफ्ट नहीं मिला।" : "No drafts match your search or status filter.")}</td></tr>}
      </tbody></table></div><div className="module-records-foot"><span>{hi ? "डेमो UI · डेटा केवल इसी ब्राउज़र में सेव है; बिल और भुगतान स्थानीय Accounting/Ledger में पोस्ट होते हैं।" : "Demo UI · data is stored in this browser only; bills and payments post to the local Accounting/Ledger."}</span><span>{filteredDrafts.length} / {drafts.length}</span></div>
    </section>
    <section className="bp-report-panel" aria-labelledby="bp-report-title">
      <div className="module-records-head"><div><h2 id="bp-report-title">{hi ? "Purchase Reports & Analytics" : "Block Purchase Reports & Analytics"}</h2><p>{hi ? "Purchase, Block, TON, Valuation और Supplier Outstanding का सारांश।" : "Summary of purchases, blocks, TON, valuation and supplier outstanding."}</p></div><div className="bp-report-actions"><button type="button" className="secondary-btn" aria-expanded={showReports} onClick={() => setShowReports(value => !value)}>{showReports ? (hi ? "रिपोर्ट छुपाएँ" : "Hide reports") : (hi ? "रिपोर्ट व विश्लेषण" : "Reports & Analytics")}</button><button type="button" className="secondary-btn" disabled={!canDo(role, "purchase", "view")} onClick={() => exportCsv("purchase")}>{hi ? "Purchase CSV" : "Export Purchase CSV"}</button><button type="button" className="secondary-btn" disabled={!canDo(role, "purchase", "view")} onClick={() => exportCsv("blocks")}>{hi ? "Block CSV" : "Export Block CSV"}</button></div></div>
      <div className="bp-report-grid"><StatCard label={hi ? "Purchases" : "Purchases"} icon={<Boxes size={18}/>} tone="blue" value={reportRows.length} foot={hi ? "फ़िल्टर के अनुसार" : "Filtered records"} /><StatCard label={hi ? "औसत Negotiated Rate" : "Average negotiated rate"} icon={<TrendingUp size={18}/>} tone="violet" value={<>₹{averageRate.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</>} foot={hi ? "प्रति TON · फ़िल्टर किए गए रिकॉर्ड का औसत" : "Per TON · average of filtered records"} /><StatCard label={hi ? "कुल ब्लॉक" : "Total blocks"} icon={<Layers size={18}/>} tone="green" value={reportTotals.blocks} foot={hi ? "दर्ज ब्लॉक" : "Recorded blocks"} /><StatCard label={hi ? "कुल वजन" : "Total weight"} icon={<Scale size={18}/>} tone="amber" value={<>{reportTotals.ton.toFixed(3)} TON</>} foot={hi ? "दर्ज ब्लॉक वजन" : "Recorded block weight"} /><StatCard label={hi ? "Block Valuation" : "Block valuation"} icon={<IndianRupee size={18}/>} tone="blue" value={<>₹{reportTotals.valuation.toLocaleString("en-IN",{maximumFractionDigits:2})}</>} foot={hi ? "TON × Negotiated Rate" : "TON × negotiated rate"} /><StatCard label={hi ? "Invoice + खर्च" : "Invoice + expenses"} icon={<Receipt size={18}/>} tone="violet" value={<>₹{(reportTotals.invoice+reportTotals.expenses).toLocaleString("en-IN",{maximumFractionDigits:2})}</>} foot={hi ? "दर्ज बिलों पर आधारित" : "Based on saved bills"} /><StatCard label={hi ? "Supplier Outstanding" : "Supplier outstanding"} icon={<Wallet size={18}/>} tone="amber" value={<>₹{reportTotals.outstanding.toLocaleString("en-IN",{maximumFractionDigits:2})}</>} foot={hi ? "बिल + खर्च − भुगतान" : "Invoice + expenses − payments"} /><StatCard label={hi ? "Supplier Credit" : "Supplier credit"} icon={<Wallet size={18}/>} tone="green" value={<>₹{reportTotals.supplierCredit.toLocaleString("en-IN",{maximumFractionDigits:2})}</>} foot={hi ? "भुगतान / Return के बाद क्रेडिट" : "Credit after payments and returns"} /></div>
      {showReports && <>
      <p className="bp-measurement-footnote">{hi ? `समझें: Block valuation ₹${reportTotals.valuation.toLocaleString("en-IN", { maximumFractionDigits: 2 })} = TON × negotiated rate। Invoice + expenses ₹${(reportTotals.invoice + reportTotals.expenses).toLocaleString("en-IN", { maximumFractionDigits: 2 })} में saved bills/trips के freight, loading, royalty आदि खर्च जुड़े हैं। Supplier outstanding ₹${reportTotals.outstanding.toLocaleString("en-IN", { maximumFractionDigits: 2 })} = returns/credit notes के बाद payable − paid ₹${reportTotals.paid.toLocaleString("en-IN", { maximumFractionDigits: 2 })}।` : `How to read: Block valuation ₹${reportTotals.valuation.toLocaleString("en-IN", { maximumFractionDigits: 2 })} = TON × negotiated rate. Invoice + expenses ₹${(reportTotals.invoice + reportTotals.expenses).toLocaleString("en-IN", { maximumFractionDigits: 2 })} adds freight, loading, royalty and other charges from saved bills and trips over the invoice amount. Supplier outstanding ₹${reportTotals.outstanding.toLocaleString("en-IN", { maximumFractionDigits: 2 })} = payable after returns/credit notes − paid ₹${reportTotals.paid.toLocaleString("en-IN", { maximumFractionDigits: 2 })}.`}</p>
      <div className="bp-supplier-report"><h3>{hi ? "Supplier-wise Purchase Summary" : "Supplier-wise Purchase Summary"}</h3><div className="bp-block-table-wrap" role="region" tabIndex={0} aria-label={hi ? "ब्लॉक विवरण की स्क्रॉल होने वाली तालिका" : "Scrollable block details table"}><table className="module-table"><thead><tr>{(hi ? ["Supplier","Purchases","Blocks","TON","Valuation (₹)","Paid (₹)","Outstanding (₹)","Supplier Credit (₹)"] : ["Supplier","Purchases","Blocks","TON","Valuation (₹)","Paid (₹)","Outstanding (₹)","Supplier Credit (₹)"]).map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{supplierReportRows.map(item => <tr key={item.supplier}><td>{item.supplier}</td><td>{item.purchases}</td><td>{item.blocks}</td><td>{item.ton.toFixed(3)}</td><td>₹{item.valuation.toLocaleString("en-IN",{maximumFractionDigits:2})}</td><td>₹{item.paid.toLocaleString("en-IN",{maximumFractionDigits:2})}</td><td>₹{item.outstanding.toLocaleString("en-IN",{maximumFractionDigits:2})}</td><td>₹{item.supplierCredit.toLocaleString("en-IN",{maximumFractionDigits:2})}</td></tr>)}{supplierReportRows.length === 0 && <tr><td colSpan={8} className="module-no-results">{hi ? "दिखाने के लिए कोई supplier record नहीं है।" : "No supplier records to display."}</td></tr>}</tbody></table></div></div>
      <div className="module-records-foot"><span>{hi ? "रिपोर्ट वर्तमान browser-local records पर आधारित है। CSV में फ़िल्टर किए गए रिकॉर्ड export होंगे।" : "Reports use current browser-local records. CSV exports the currently filtered records."}</span><span>{hi ? "कुल भुगतान" : "Total paid"}: ₹{reportTotals.paid.toLocaleString("en-IN",{maximumFractionDigits:2})}</span></div>
      </>}
    </section>
    {open && <Modal className="bp-purchase-modal" icon={<Boxes size={20}/>} title={hi ? (editingId ? "ब्लॉक खरीद ड्राफ्ट संपादित करें" : "नई ब्लॉक खरीद") : (editingId ? "Edit Block Purchase Draft" : "New Block Purchase")} description={hi ? "खरीद की बेसिक और Negotiation जानकारी" : "Purchase basics, block measurement, weighment and valuation — saved as one draft."} labelledBy="block-purchase-dialog-title" describedBy="block-purchase-dialog-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={requestCloseMain} onHelp={() => setHelpTopic("draft")} helpLabel={hi ? "मदद" : "Help"} onSubmit={save} footer={<><span className="bp-modal-summary">{form.blocks.length} {hi ? "ब्लॉक" : "blocks"} · {measuredTon.toFixed(3)} TON · <strong>₹{purchaseValue.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong></span><span className="bp-modal-footer-actions"><button type="button" className="secondary-btn" onClick={requestCloseMain}>{hi ? "रद्द करें" : "Cancel"}</button><button type="submit" className="primary-btn"><Save size={15}/>{hi ? (editingId ? "बदलाव सेव करें" : "ड्राफ्ट सेव करें") : (editingId ? "Save Changes" : "Save Draft")}</button></span></>} footerNote={hi ? "माप इसी ड्राफ्ट के साथ सेव होंगे; Weighment और TON मूल्यांकन ड्राफ्ट में दर्ज हो सकता है; Inward पर Block Yard stock और inventory movement पोस्ट होगा।" : "Measurements and draft weighment are saved here; inward posts Block Yard stock and inventory movements."} headerExtra={<>
      {storageConflict && <div className="module-notice" role="alert"><CircleAlert size={16}/>{hi ? "दूसरे tab में Purchase data बदल गया है। Latest data reload करने पर इस tab के unsaved बदलाव हटेंगे।" : "Purchase data changed in another tab. Reloading the latest data will discard unsaved changes in this tab."} <button type="button" className="text-link" onClick={reloadLatest}>{hi ? "Latest data reload करें" : "Reload latest data"}</button></div>}
     {notice && <div className="module-notice" role="status">{notice}</div>}<nav className="bp-stepnav" aria-label={hi ? "चरण" : "Purchase steps"}>{[["bp-basics-title", "1", hi ? "बेसिक्स" : "Basics"], ["bp-measurement-title", "2", hi ? "ब्लॉक" : "Blocks"], ["bp-weighment-title", "3", hi ? "वजन" : "Weighment"], ["bp-valuation-title", "4", hi ? "मूल्य" : "Valuation"], ["bp-inward-title", "5", hi ? "Inward" : "Inward"]].map(([id, num, label]) => <button key={id} type="button" className={[activeStep === id ? "is-active" : "", stepDone[id] ? "is-done" : ""].filter(Boolean).join(" ") || undefined} aria-current={activeStep === id ? "true" : undefined} onClick={() => { setActiveStep(id); document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><span className="bp-step-num" aria-hidden="true">{stepDone[id] ? "✓" : num}</span>{label}</button>)}</nav></>}><section className="bp-basics-section" aria-labelledby="bp-basics-title"><div className="bp-measurement-heading"><div><h3 id="bp-basics-title">{hi ? "चरण 1 · खरीद की बेसिक जानकारी" : "Step 1 · Purchase Basics"}</h3><p>{hi ? "तारीख, सप्लायर, ग्रेनाइट और Negotiated Rate दर्ज करें।" : "Date, supplier, granite and the negotiated rate."}</p></div></div><div className="master-form-grid">
        <label>{hi ? "खरीद तारीख" : "Purchase Date"} <span className="bp-required" aria-hidden="true">*</span><input ref={firstField} type="date" value={form.date} onChange={e => update("date", e.target.value)} required/></label>
        <label>{hi ? "सप्लायर" : "Supplier"} <span className="bp-required" aria-hidden="true">*</span><input list="bp-supplier-list" value={form.supplier} onChange={e => update("supplier", e.target.value)} placeholder={hi ? "सप्लायर का नाम" : "Supplier name"} required maxLength={120}/></label>
        <label>{hi ? "ग्रेनाइट प्रकार" : "Granite Type"} <span className="bp-required" aria-hidden="true">*</span><input list="bp-granite-list" value={form.granite} onChange={e => update("granite", e.target.value)} placeholder={hi ? "जैसे Black Galaxy" : "e.g. Black Galaxy"} required maxLength={100}/></label>
        <label>{hi ? "खरीद स्थान" : "Purchase Location"}<select value={form.location} onChange={e => update("location", e.target.value)}><option value="Quarry">Quarry</option><option value="Supplier Yard">Supplier Yard</option><option value="Factory">Factory</option><option value="Other">Other</option></select></label>
        <label>{hi ? "Negotiated Rate (₹ / TON)" : "Negotiated Rate (₹ / TON)"} <span className="bp-required" aria-hidden="true">*</span><input type="number" inputMode="decimal" min="0.01" max="100000000" step="0.01" value={form.rate} onChange={e => update("rate", e.target.value)} placeholder="e.g. 12000" required/></label>
        <label>{hi ? "गाड़ी / ट्रिप नंबर" : "Vehicle / Trip No."}<input value={form.vehicleNo || ""} onChange={e => update("vehicleNo", e.target.value)} placeholder="RJ-XX-XX-0000" maxLength={30}/></label>
        <label>{hi ? "बातचीत करने वाला" : "Negotiated By"}<input value={form.negotiatedBy} onChange={e => update("negotiatedBy", e.target.value)} maxLength={100}/></label>
        <label>{hi ? "भुगतान शर्तें" : "Payment Terms"}<select value={form.paymentTerms} onChange={e => update("paymentTerms", e.target.value)}><option value="Advance">Advance</option><option value="Immediate">Immediate</option><option value="Credit">Credit</option><option value="Part Payment">Part Payment</option></select></label>
        <label>{hi ? "लोडिंग की जिम्मेदारी" : "Loading Responsibility"}<select value={form.loading} onChange={e => update("loading", e.target.value)}><option value="Supplier">Supplier</option><option value="Factory">Factory</option><option value="Shared">Shared</option></select></label>
        <label>{hi ? "ट्रांसपोर्ट की जिम्मेदारी" : "Transport Responsibility"}<select value={form.transport} onChange={e => update("transport", e.target.value)}><option value="Supplier">Supplier</option><option value="Factory">Factory</option><option value="Shared">Shared</option></select></label>
        <label className="full-width">{hi ? "Negotiation / अन्य शर्तें" : "Negotiation / Other Terms"}<textarea value={form.notes} onChange={e => update("notes", e.target.value)} rows={3} maxLength={1000}/></label><datalist id="bp-supplier-list">{masterParties.map(name => <option key={name} value={name}/>)}</datalist><datalist id="bp-granite-list">{masterGranites.map(name => <option key={name} value={name}/>)}</datalist>
      </div></section>
      <section className="bp-measurement-section" aria-labelledby="bp-measurement-title" onKeyDown={e => { const t = e.target as HTMLElement; if (e.key === "Enter" && t.closest(".bp-block-form-grid, .bp-cft-preview") && !t.closest(".bp-truck-weight-grid")) { e.preventDefault(); addBlock(); } else if (e.key === "Enter" && t.closest(".bp-block-table-wrap")) { e.preventDefault(); } }}>
        <div className="bp-measurement-heading"><div><h3 id="bp-measurement-title">{hi ? "चरण 2 · प्रत्येक ब्लॉक का माप" : "Step 2 · Individual Block Measurement"}</h3><p>{hi ? "खरीद से पहले फीट में माप दर्ज करें। CFT अपने-आप निकलेगा। Inward टिक हटाने से ब्लॉक inward से बाहर रहेगा।" : "Record dimensions in feet before purchase. CFT is calculated automatically. Untick Inward to exclude a block from inward."}</p></div><span className="module-status-pill">{form.blocks.length} {hi ? "ब्लॉक" : "blocks"}</span></div>
        <div className="bp-block-form-grid">
          <label>{hi ? "Supplier Mark / पहचान" : "Supplier Mark / Reference"}<input value={blockEntry.supplierMark} onChange={e => setBlockEntry(old => ({ ...old, supplierMark: e.target.value }))} maxLength={60} placeholder={hi ? "जैसे A-01" : "e.g. A-01"}/></label>
          <label>{hi ? "लंबाई (फीट)" : "Length (ft)"} <span className="bp-required" aria-hidden="true">*</span><input type="number" inputMode="decimal" min="0.01" max="500" step="0.01" value={blockEntry.length} onChange={e => setBlockEntry(old => ({ ...old, length: e.target.value }))} placeholder={hi ? "जैसे 8.5" : "e.g. 8.5"}/></label>
          <label>{hi ? "चौड़ाई (फीट)" : "Width (ft)"} <span className="bp-required" aria-hidden="true">*</span><input type="number" inputMode="decimal" min="0.01" max="500" step="0.01" value={blockEntry.width} onChange={e => setBlockEntry(old => ({ ...old, width: e.target.value }))} placeholder={hi ? "जैसे 5.2" : "e.g. 5.2"}/></label>
          <label>{hi ? "ऊँचाई (फीट)" : "Height (ft)"} <span className="bp-required" aria-hidden="true">*</span><input type="number" inputMode="decimal" min="0.01" max="500" step="0.01" value={blockEntry.height} onChange={e => setBlockEntry(old => ({ ...old, height: e.target.value }))} placeholder={hi ? "जैसे 4.0" : "e.g. 4.0"}/></label>
          <label>{hi ? "गुणवत्ता" : "Quality"}<select value={blockEntry.quality} onChange={e => setBlockEntry(old => ({ ...old, quality: e.target.value }))}><option>Premium</option><option>Good</option><option>Standard</option><option>Commercial</option><option>Reject / Hold</option></select></label>
          <label>{hi ? "ब्लॉक फोटो (वैकल्पिक · 1 MB तक)" : "Block Photo (optional · up to 1 MB)"}<input type="file" accept="image/*" onChange={e => { attachBlockPhoto(e.target.files?.[0]); e.target.value = ""; }}/>{blockEntry.photoDataUrl && <img src={blockEntry.photoDataUrl} alt={blockEntry.photoName || blockEntry.id} style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 6 }} />}{blockEntry.photoName && <small>{blockEntry.photoName}</small>}</label>
          {form.weighmentMode === "individual" && <label>{hi ? "ब्लॉक वजन (TON)" : "Block Weight (TON)"}<input type="number" inputMode="decimal" min="0.001" max="10000" step="0.001" value={blockEntry.weightTon} onChange={e => setBlockEntry(old => ({ ...old, weightTon: e.target.value }))} placeholder="e.g. 8.250"/><small>{hi ? "Inward के लिए ज़रूरी" : "Required for inward"}</small></label>}
          <label className="bp-block-notes">{hi ? "नोट्स" : "Notes"}<input value={blockEntry.notes} onChange={e => setBlockEntry(old => ({ ...old, notes: e.target.value }))} maxLength={250}/></label>
        </div>
        <div className="bp-cft-preview"><span>{hi ? "Calculated Volume" : "Calculated Volume"}</span><strong>{blockEntry.length && blockEntry.width && blockEntry.height && [blockEntry.length, blockEntry.width, blockEntry.height].every(v => Number.isFinite(Number(v)) && Number(v) > 0) ? (Number(blockEntry.length) * Number(blockEntry.width) * Number(blockEntry.height)).toFixed(2) + " CFT" : "—"}</strong><button type="button" className="secondary-btn" onClick={addBlock}><Plus size={14}/>{form.blocks.some(block => block.id === blockEntry.id) ? (hi ? "ब्लॉक अपडेट करें" : "Update Block") : (hi ? "ब्लॉक जोड़ें" : "Add Block")}</button></div>
        {blockNotice && <p className="bp-inline-notice" role="status">{blockNotice}</p>}
        {form.blocks.length > 0 && <div className="bp-block-table-wrap" role="region" tabIndex={0} aria-label={hi ? "ब्लॉक विवरण की स्क्रॉल होने वाली तालिका" : "Scrollable block details table"}><table className="module-table"><thead><tr>{(hi ? ["Inward","अस्थायी ID","Permanent Block ID","Supplier Mark","माप (L×W×H)","CFT","वजन (TON)","Quality","Photo","Action"] : ["Inward","Temporary ID","Permanent Block ID","Supplier Mark","Dimensions (L×W×H)","CFT","Weight (TON)","Quality","Photo","Actions"]).map(col => <th key={col}>{col}</th>)}</tr></thead><tbody>{form.blocks.map(block => <tr key={block.id}><td><input type="checkbox" checked={!!block.permanentBlockId || !inwardExcluded.includes(block.id)} disabled={!!block.permanentBlockId} title={block.permanentBlockId ? (hi ? "Inward हो चुका ब्लॉक" : "Already inwarded") : undefined} onChange={e => setInwardExcluded(old => e.target.checked ? old.filter(id => id !== block.id) : [...old, block.id])} aria-label={`Inward ${block.id}`} /></td><td>{block.id}</td><td>{block.permanentBlockId || (hi ? "अभी जारी नहीं" : "Not issued yet")}</td><td>{block.supplierMark || "—"}</td><td>{block.length} × {block.width} × {block.height} ft</td><td>{(Number(block.length) * Number(block.width) * Number(block.height)).toFixed(2)}</td><td>{form.weighmentMode === "truck" ? <input aria-label={`Weight for ${block.id}`} type="number" inputMode="decimal" min="0.001" max="10000" step="0.001" value={block.weightTon} onChange={e => setForm(old => ({ ...old, blocks: old.blocks.map(item => item.id === block.id ? { ...item, weightTon: e.target.value } : item) }))}/> : (block.weightTon || "—")}</td><td>{block.quality}</td><td>{block.photoDataUrl ? <img src={block.photoDataUrl} alt={block.photoName || block.id} style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 6 }} /> : (block.photoName || "—")}</td><td><div className="block-purchase-row-actions"><button type="button" className="text-link" onClick={() => editBlock(block)}><Pencil size={13}/>{hi ? "बदलें" : "Edit"}</button><button type="button" className="text-link danger-link" onClick={() => removeBlock(block)}><Trash2 size={13}/>{hi ? "हटाएँ" : "Remove"}</button></div></td></tr>)}</tbody></table></div>}
        <section className="bp-weighment-section" aria-labelledby="bp-weighment-title">
          <div className="bp-measurement-heading"><div><h3 id="bp-weighment-title">{hi ? "चरण 3 · Weighment / वजन" : "Step 3 · Weighment"}</h3><p>{hi ? "वजन TON में दर्ज करें। Individual या Truck-wise तरीका चुनें।" : "Enter weights in TON. Choose individual block or truck-wise weighment."}</p></div><span className="module-status-pill">{hi ? "वैकल्पिक ड्राफ्ट चरण" : "Draft step"}</span></div>
          <div className="bp-weighment-mode"><label>{hi ? "वजन दर्ज करने का तरीका" : "Weighment method"}<select value={form.weighmentMode} onChange={e => setForm(old => ({ ...old, weighmentMode: e.target.value as "individual" | "truck" }))}><option value="individual">{hi ? "प्रत्येक ब्लॉक का अलग वजन" : "Individual block weight"}</option><option value="truck">{hi ? "Truck Gross / Tare Weight" : "Truck gross / tare weight"}</option></select></label></div>
          {form.weighmentMode === "truck" && <div className="bp-block-form-grid bp-truck-weight-grid"><label>{hi ? "Gross Weight (TON)" : "Gross Weight (TON)"}<input type="number" inputMode="decimal" min="0.001" step="0.001" value={form.grossWeightTon} onChange={e => update("grossWeightTon", e.target.value)} placeholder="e.g. 42.500"/></label><label>{hi ? "Tare Weight (TON)" : "Tare Weight (TON)"}<input type="number" inputMode="decimal" min="0" step="0.001" value={form.tareWeightTon} onChange={e => update("tareWeightTon", e.target.value)} placeholder="e.g. 18.200"/></label><div className="bp-net-weight"><span>Net Weight</span><strong>{form.grossWeightTon && form.tareWeightTon && truckNet > 0 ? truckNet.toFixed(3) : "—"} TON</strong></div></div>}
          {form.blocks.length === 0 && <p className="bp-valuation-empty">{hi ? "पहले Step 2 में ब्लॉक जोड़ें, फिर यहाँ वजन दर्ज करें।" : "Add blocks in Step 2 first, then enter weight here."}</p>}{form.blocks.length > 0 && <div className="bp-allocation-table" role="region" tabIndex={0} aria-label={hi ? "ब्लॉक वजन आवंटन तालिका" : "Scrollable block weight allocation table"}><table className="module-table"><thead><tr><th>{hi ? "ब्लॉक" : "Block"}</th><th>{hi ? "आवंटित वजन (TON)" : "Allocated Weight (TON)"}</th></tr></thead><tbody>{form.blocks.map(block => <tr key={block.id}><td>{block.supplierMark || block.id}</td><td><input aria-label={`Weight for ${block.id}`} type="number" inputMode="decimal" min="0.001" max="10000" step="0.001" value={block.weightTon} onChange={e => setForm(old => ({ ...old, blocks: old.blocks.map(item => item.id === block.id ? { ...item, weightTon: e.target.value } : item) }))}/></td></tr>)}</tbody></table></div>}
          <div className="bp-weighment-summary"><span>{hi ? "कुल दर्ज वजन" : "Total entered weight"}<strong>{measuredTon.toFixed(3)} TON</strong></span>{form.weighmentMode === "truck" && <span>{hi ? "Truck Net Weight" : "Truck net weight"}<strong>{Number.isFinite(truckNet) && truckNet > 0 ? truckNet.toFixed(3) : "—"} TON</strong></span>}</div>
          {form.weighmentMode === "truck" && form.grossWeightTon && form.tareWeightTon && <p className={Math.abs(allocatedTon - truckNet) <= 0.01 && truckNet > 0 ? "bp-reconcile-ok" : "bp-inline-notice"} role="status">{Math.abs(allocatedTon - truckNet) <= 0.01 && truckNet > 0 ? (hi ? "Truck Net और Block Allocation का मिलान हो गया।" : "Truck net weight reconciles with block allocations.") : (hi ? `अंतर: ${(truckNet - allocatedTon).toFixed(3)} TON — पहले मिलान करें।` : `Difference: ${(truckNet - allocatedTon).toFixed(3)} TON — reconcile before saving weighment.`)}</p>}
          <section className="bp-valuation-section" aria-labelledby="bp-valuation-title">
            <div className="bp-measurement-heading"><div><h3 id="bp-valuation-title">{hi ? "चरण 4 · ब्लॉक-वार खरीद मूल्य" : "Step 4 · Block-wise Purchase Valuation"}</h3><p>{hi ? "प्रत्येक ब्लॉक का वजन × समान Negotiated Rate से राशि निकलेगी।" : "Each block amount is calculated from its weight × the negotiated rate."}</p></div><span className="module-status-pill">₹ / TON</span></div>
            {form.blocks.length === 0 ? <p className="bp-valuation-empty">{hi ? "पहले Step 2 में ब्लॉक जोड़ें।" : "Add blocks in Step 2 to calculate valuation."}</p> : <div className="bp-valuation-table-wrap" role="region" tabIndex={0} aria-label={hi ? "ब्लॉक मूल्यांकन तालिका" : "Scrollable block valuation table"}><table className="module-table"><thead><tr>{(hi ? ["ब्लॉक","वजन (TON)","दर (₹/TON)","राशि (₹)","स्थिति"] : ["Block","Weight (TON)","Rate (₹/TON)","Amount (₹)","Status"]).map((col, i) => <th key={col} className={i >= 1 && i <= 3 ? "bp-num" : undefined}>{col}</th>)}</tr></thead><tbody>{form.blocks.map(block => { const weight = Number(block.weightTon); const validWeight = block.weightTon.trim() !== "" && Number.isFinite(weight) && weight > 0; const amount = validWeight ? weight * (Number(form.rate) || 0) : 0; return <tr key={`valuation-${block.id}`}><td>{block.supplierMark || block.id}</td><td className="bp-num">{validWeight ? weight.toFixed(3) : "—"}</td><td className="bp-num">₹{(Number(form.rate) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td><td className="bp-num">{validWeight ? `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "—"}</td><td><span className={`module-status-pill ${validWeight ? "is-progress" : ""}`}>{validWeight ? (hi ? "गणना हुई" : "Calculated") : (hi ? "वजन बाकी" : "Weight pending")}</span></td></tr>; })}</tbody></table></div>}
            <div className="bp-valuation-total"><span>{hi ? "कुल दर्ज वजन" : "Total weighed quantity"}<strong>{measuredTon.toFixed(3)} TON</strong></span><span>{hi ? "Negotiated Rate" : "Negotiated rate"}<strong>₹{(Number(form.rate) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })} / TON</strong></span><span className="bp-valuation-grand-total">{hi ? "कुल अनुमानित खरीद राशि" : "Total indicative purchase amount"}<strong>₹{purchaseValue.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong></span></div>
            <p className="bp-measurement-footnote">{hi ? "यह राशि केवल ड्राफ्ट valuation है। इसमें freight, loading, royalty, GST या अन्य अतिरिक्त खर्च शामिल नहीं हैं, जब तक वे negotiated rate में शामिल न हों। Supplier bill और expense allocation अगले चरण में अलग से दर्ज होंगे।" : "This is draft valuation only. Freight, loading, royalty, GST and other additional costs are excluded unless included in the negotiated rate. Supplier bill and expense allocation will be handled separately."}</p>
          </section>
        </section>
      </section>
      <section className="bp-inward-section" aria-labelledby="bp-inward-title">
        <div className="bp-measurement-heading"><div><h3 id="bp-inward-title">{hi ? "चरण 5 · Purchase Inward & Permanent Block ID" : "Step 5 · Purchase Inward & Permanent Block ID"}</h3><p>{hi ? "सभी ब्लॉकों का माप और वजन पूरा होने पर inward confirm करें।" : "Confirm inward after dimensions and weights are complete for every block."}</p></div><span className={`module-status-pill ${editingId && drafts.find(row => row.id === editingId)?.status === "Inwarded" ? "is-positive" : "is-progress"}`}>{editingId && drafts.find(row => row.id === editingId)?.status === "Inwarded" ? (hi ? "Inwarded" : "Inwarded") : (hi ? "Pending Inward" : "Pending Inward")}</span></div>
        <div className="bp-inward-checks"><span>{inwardBlocks.length > 0 && inwardBlocks.every(block => block.length && block.width && block.height) ? "✓" : "○"} {hi ? "चुने गए सभी ब्लॉकों का माप" : "Dimensions entered for all selected blocks"}</span><span>{inwardBlocks.length > 0 && inwardBlocks.every(block => block.weightTon.trim() && Number(block.weightTon) > 0) ? "✓" : "○"} {hi ? "चुने गए सभी ब्लॉकों का वजन" : "Weight entered for all selected blocks"}</span>{form.weighmentMode === "truck" && <span>{truckCheck.valid ? "✓" : "○"} {hi ? "Truck reconciliation" : "Truck reconciliation"}</span>}</div>
        <p className="bp-measurement-footnote">{hi ? "Confirm करने पर BLK-YYYY-#### Permanent Block ID जारी होगी, Block Yard rows और inventory movements पोस्ट होंगे; accounting entries supplier bill सेव होने पर पोस्ट होंगे।" : "Confirmation assigns BLK-YYYY-#### permanent block IDs, posts Block Yard rows and inventory movements; accounting entries are posted when the supplier bill is saved."}</p>
        <div><button type="button" className="primary-btn" disabled={!canDo(role, "purchase", "approve") || !inwardReady || (editingId ? drafts.find(row => row.id === editingId)?.status === "Inwarded" : false)} onClick={() => { if (window.confirm(hi ? "क्या आप इस खरीद का inward पूरा करना चाहते हैं? Permanent Block IDs जारी होंगी।" : "Complete inward for this purchase and assign permanent Block IDs?")) completeInward(); }}><Boxes size={15}/>{hi ? "Approve & Complete Inward" : "Approve & Complete Inward"}</button>{(editingId ? drafts.find(row => row.id === editingId)?.status === "Inwarded" : false) ? <small className="bp-inward-reason">{hi ? "यह खरीद पहले से Inward हो चुकी है।" : "This purchase is already inwarded."}</small> : !canDo(role, "purchase", "approve") ? <small className="bp-inward-reason">{hi ? "Inward के लिए approve अनुमति चाहिए।" : "Approve permission is required for inward."}</small> : !inwardReady ? <small className="bp-inward-reason">{hi ? "पहले ऊपर की checklist पूरी करें।" : "Complete the checklist above first."}</small> : null}</div>
      </section>
    </Modal>}
    {docDraft && <Modal className="bp-bill-modal" title={hi ? "दस्तावेज़" : "Documents"} description={`${docDraft.id} · ${docDraft.supplier}`} labelledBy="bp-doc-title" describedBy="bp-doc-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={() => setDocDraftId(null)} footer={<button type="button" className="secondary-btn" onClick={() => setDocDraftId(null)}>{hi ? "बंद करें" : "Close"}</button>}>
      {docNotice && <div className="module-notice" role="status">{docNotice}</div>}
      <div className="master-form-grid">
        <label>{hi ? "दस्तावेज़ प्रकार" : "Document Type"}<select value={docKind} onChange={e => setDocKind(e.target.value as PurchaseDocumentKind)}>{(Object.keys(DOC_KIND_LABELS) as PurchaseDocumentKind[]).map(kind => <option key={kind} value={kind}>{hi ? DOC_KIND_LABELS[kind][1] : DOC_KIND_LABELS[kind][0]}</option>)}</select></label>
        <label>{hi ? "फाइल (1 MB तक image/PDF)" : "File (image/PDF up to 1 MB)"}<input type="file" accept="image/*,application/pdf" onChange={e => { attachDocument(e.target.files?.[0]); e.target.value = ""; }}/></label>
      </div>
      {(docDraft.documents || []).length > 0 ? <div className="bp-block-table-wrap" role="region" tabIndex={0} aria-label={hi ? "दस्तावेज़ सूची" : "Document list"}><table className="module-table"><thead><tr><th>{hi ? "प्रकार" : "Type"}</th><th>{hi ? "फाइल" : "File"}</th><th>{hi ? "आकार" : "Size"}</th><th>{hi ? "जोड़ा गया" : "Attached"}</th><th>{hi ? "कार्रवाई" : "Actions"}</th></tr></thead><tbody>{(docDraft.documents || []).map(doc => <tr key={doc.id}><td>{hi ? DOC_KIND_LABELS[doc.kind][1] : DOC_KIND_LABELS[doc.kind][0]}</td><td>{doc.dataUrl.startsWith("data:image") && <img src={doc.dataUrl} alt={doc.name} style={{ width: 36, height: 36, objectFit: "cover", borderRadius: 6, verticalAlign: "middle", marginRight: 6 }} />}{doc.name}</td><td>{doc.sizeKb} KB</td><td>{new Date(doc.at).toLocaleString()}</td><td><a className="text-link" href={doc.dataUrl} target="_blank" rel="noreferrer">{hi ? "देखें" : "View"}</a>{" "}<button type="button" className="text-link danger-link" onClick={() => removeDocument(doc)}>{hi ? "हटाएँ" : "Remove"}</button></td></tr>)}</tbody></table></div> : <p className="bp-inline-notice">{hi ? "अभी कोई दस्तावेज़ नहीं जुड़ा है।" : "No documents attached yet."}</p>}
      <p className="bp-inline-notice">{hi ? "दस्तावेज़ इसी खरीद रिकॉर्ड के साथ इस ब्राउज़र में सेव होते हैं।" : "Documents are stored with this purchase record in this browser."}</p>
    </Modal>}
    {paymentEditingId && paymentDraft && <Modal className="bp-bill-modal" title={hi ? "चरण 7 · Supplier Payment & Ledger" : "Step 7 · Supplier Payment & Ledger"} description={`${paymentDraft.id} · ${paymentDraft.supplier}`} labelledBy="bp-payment-title" describedBy="bp-payment-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={closePaymentGuarded} onHelp={() => setHelpTopic("payment")} helpLabel={hi ? "मदद" : "Help"} footer={<><button type="button" className="secondary-btn" onClick={closePaymentGuarded}>{hi ? "बंद करें" : "Close"}</button><button type="button" className="primary-btn" disabled={paymentCreditor === "transporter" ? activeOutstanding <= 0 : Boolean(paymentDraft.supplierBill) && activeOutstanding <= 0} onClick={savePayment}><Save size={15}/>{hi ? "भुगतान दर्ज करें" : "Record Payment"}</button></>}>
      <div className="bp-bill-summary"><span>{hi ? "Supplier Payable" : "Supplier Payable"}<strong>₹{(paymentSummary?.supplierPayable ?? 0).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span><span>{hi ? "Transporter Payable" : "Transporter Payable"}<strong>₹{(paymentSummary?.transporterPayable ?? 0).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span><span>{hi ? "कुल देय" : "Total Payable"}<strong>₹{((paymentSummary ? paymentSummary.supplierPayable + paymentSummary.transporterPayable : 0)).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span><span>{hi ? "Supplier Paid" : "Supplier Paid"}<strong>₹{(paymentSummary?.supplierPaid ?? 0).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span><span>{hi ? "Transporter Paid" : "Transporter Paid"}<strong>₹{transporterPaid.toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span><span className="bp-bill-grand-total">{hi ? "कुल बकाया" : "Total Outstanding"}<strong>₹{(supplierPaymentOutstanding + transporterPaymentOutstanding).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span></div>
      <div className="bp-bill-form-grid">
        <label className="full-width">{hi ? "भुगतान किसे?" : "Pay To"}<select value={paymentCreditor} onChange={e => { setPaymentCreditor(e.target.value as "supplier" | "transporter"); setPaymentForm(emptyPaymentForm()); paymentSnapshotRef.current = JSON.stringify(emptyPaymentForm()); setPaymentNotice(""); }}><option value="supplier">Supplier · {paymentDraft.supplier}</option>{(paymentSummary?.transporterPayable || 0) > 0 && <option value="transporter">Transporter · Separate Freight Bill</option>}</select></label>
        <div className="full-width bp-inline-notice">{!paymentDraft.supplierBill && paymentCreditor === "supplier" ? (hi ? "Advance payment: Supplier Bill आने से पहले जमा राशि दर्ज करें। Bill सेव होने के बाद Apply Advance से इसे payable में allocate करें; तब तक यह अलग advance balance रहेगा।" : "Advance payment: record money paid before the supplier bill arrives. After the bill is saved, use Apply Advance to allocate it against the payable; until then it remains a separate advance balance.") : <>{paymentCreditor === "supplier" ? "Supplier" : "Transporter"} · {hi ? "कुल देय" : "Payable"}: ₹{(paymentCreditor === "supplier" ? paymentSummary?.netSupplierPayable ?? 0 : paymentSummary?.transporterPayable ?? 0).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})} · {hi ? "भुगतान" : "Paid"}: ₹{activePaid.toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})} · {hi ? "बकाया" : "Outstanding"}: ₹{activeOutstanding.toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}{paymentCreditor === "supplier" && (paymentSummary?.supplierCredit ?? 0) > 0 ? ` · Supplier credit: ₹${paymentSummary!.supplierCredit.toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}` : ""}</>}</div>
        {paymentCreditor === "supplier" && paymentDraft.supplierBill && advancePaid > 0 && <section className="full-width bp-inline-notice" aria-label="Supplier advance adjustment">
          <strong>{hi ? "Advance Adjustment" : "Supplier Advance Adjustment"}</strong>
          <div>{hi ? "Advance जमा" : "Advance received"}: {money(advancePaid)} · {hi ? "पहले समायोजित" : "Already adjusted"}: {money(advanceAdjusted)} · {hi ? "शेष उपलब्ध" : "Available"}: {money(advanceAvailable)} · {hi ? "अभी समायोज्य" : "Adjustable now"}: {money(advanceAdjustableNow)}</div>
          {advanceAdjustableNow > 0.005 && <div className="bp-bill-form-grid">
            <label>{hi ? "समायोजन तारीख" : "Adjustment Date"}<input type="date" value={advanceAdjustmentDate} onChange={e => setAdvanceAdjustmentDate(e.target.value)} /></label>
            <label>{hi ? "समायोजन राशि (₹)" : "Adjustment Amount (₹)"}<input type="number" min="0.01" max={advanceAdjustableNow} step="0.01" value={advanceAdjustmentAmount} onChange={e => setAdvanceAdjustmentAmount(e.target.value)} /></label>
            <label className="full-width">{hi ? "नोट्स" : "Notes"}<input value={advanceAdjustmentNotes} maxLength={250} onChange={e => setAdvanceAdjustmentNotes(e.target.value)} /></label>
            <button type="button" className="secondary-btn" onClick={applyAdvanceAdjustment}>{hi ? "Advance समायोजित करें" : "Apply Advance"}</button>
          </div>}
          {(paymentDraft.advanceAdjustments || []).length > 0 && <div>{(paymentDraft.advanceAdjustments || []).map(item => <p key={item.id}><small>{item.date} · {money(Number(item.amount) || 0)} · {item.notes || "Advance allocation"} {item.reversedAt ? `· Reversed ${item.reversedAt.slice(0, 10)}` : "· Active"}</small> {!item.reversedAt && <button type="button" className="text-link danger-link" disabled={!canDo(role, "purchase", "add")} onClick={() => reverseAdvanceAdjustment(item.id)}>{hi ? "Reverse" : "Reverse"}</button>}</p>)}</div>}
          <small>{hi ? "यह allocation audit record है। Advance payment पहले ही supplier ledger में दर्ज है; इसे दोबारा भुगतान नहीं माना जाता।" : "Allocation audit record only. The original advance is already recorded in the supplier ledger and is not posted again."}</small>
        </section>}
        <label>{hi ? "भुगतान तारीख" : "Payment Date"} <span className="bp-required" aria-hidden="true">*</span><input type="date" value={paymentForm.date} onChange={e => setPaymentForm(old => ({...old,date:e.target.value}))}/></label>
        <label>{hi ? "भुगतान राशि (₹)" : "Payment Amount (₹)"} <span className="bp-required" aria-hidden="true">*</span><input type="number" min="0.01" max={paymentDraft.supplierBill ? activeOutstanding : undefined} step="0.01" value={paymentForm.amount} onChange={e => setPaymentForm(old => ({...old,amount:e.target.value}))}/></label>
        <label>{hi ? "भुगतान माध्यम" : "Payment Mode"}<select value={paymentForm.mode} onChange={e => setPaymentForm(old => ({...old,mode:e.target.value as SupplierPaymentForm["mode"]}))}><option>Bank Transfer</option><option>UPI</option><option>Cash</option><option>Cheque</option><option>Other</option></select></label>
        <label>{hi ? "UTR / Cheque / Transaction Ref." : "UTR / Cheque / Transaction Ref."}<input value={paymentForm.reference} onChange={e => setPaymentForm(old => ({...old,reference:e.target.value}))} maxLength={100}/></label>
        <label className="full-width">{hi ? "नोट्स" : "Notes"}<textarea rows={2} value={paymentForm.notes} maxLength={500} onChange={e => setPaymentForm(old => ({...old,notes:e.target.value}))}/></label>
      </div>
      {paymentNotice && <p className="bp-inline-notice" role="alert">{paymentNotice}</p>}
      <h3>{paymentCreditor === "supplier" ? (hi ? "Supplier भुगतान इतिहास" : "Supplier Payment History") : (hi ? "Transporter भुगतान इतिहास" : "Transporter Payment History")}</h3>
      <div className="bp-block-table-wrap" role="region" tabIndex={0} aria-label={hi ? "ब्लॉक विवरण की स्क्रॉल होने वाली तालिका" : "Scrollable block details table"}><table className="module-table"><thead><tr><th>{hi ? "तारीख" : "Date"}</th><th>{hi ? "राशि" : "Amount"}</th><th>{hi ? "माध्यम" : "Mode"}</th><th>{hi ? "रेफरेंस" : "Reference"}</th><th>{hi ? "कार्रवाई" : "Action"}</th></tr></thead><tbody>{activePayments.map(payment => <tr key={payment.id}><td>{formatDate(payment.date)}</td><td>₹{Number(payment.amount).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})}{paymentCreditor === "supplier" && <small className="bp-row-sub">{payment.isAdvance ? (hi ? "Advance" : "Advance") : (hi ? "सामान्य भुगतान" : "Normal payment")}</small>}</td><td>{payment.mode}</td><td>{payment.reference || "—"}</td><td><button type="button" className="text-link" disabled={!canDo(role, "purchase", "add")} onClick={() => startEditPayment(payment)}><Pencil size={13}/>{hi ? "संपादित करें" : "Edit"}</button><button type="button" className="text-link danger-link" disabled={!canDo(role, "purchase", "add")} onClick={() => removePayment(paymentDraft, paymentCreditor, payment.id)}><Trash2 size={13}/>{hi ? "हटाएँ" : "Remove"}</button></td></tr>)}{!activePayments.length && <tr><td colSpan={5}>{hi ? "अभी कोई भुगतान दर्ज नहीं है।" : "No payments recorded yet."}</td></tr>}</tbody></table></div>
      <p className="bp-measurement-footnote">{hi ? "Supplier और Transporter के भुगतान अलग-अलग browser-local histories में रखे जाते हैं और स्थानीय Accounting/Ledger में PY voucher पोस्ट करते हैं। यह वास्तविक bank verification नहीं है।" : "Supplier and transporter payments are stored in separate browser-local histories and post PY vouchers to the local Accounting/Ledger. This is not bank verification."}</p>
    </Modal>}
    {billEditingId && billDraft && <Modal className="bp-bill-modal" title={hi ? "चरण 6 · Supplier Bill & Expenses" : "Step 6 · Supplier Bill & Additional Expenses"} description={`${billDraft.id} · ${billDraft.supplier} · ${hi ? "Inward purchase के लिए बिल दर्ज करें" : "Record the supplier invoice for this inwarded purchase"}`} labelledBy="bp-bill-title" describedBy="bp-bill-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={closeBillGuarded} onHelp={() => setHelpTopic("bill")} helpLabel={hi ? "मदद" : "Help"} footer={<><button type="button" className="secondary-btn" onClick={closeBillGuarded}>{hi ? "रद्द करें" : "Cancel"}</button><button type="button" className="secondary-btn" onClick={printBill}>{hi ? "प्रिंट" : "Print Bill"}</button><button type="button" className="primary-btn" onClick={saveBill}><Save size={15}/>{hi ? "Supplier Bill सेव करें" : "Save Supplier Bill"}</button></>}>
      <div className="bp-bill-form-grid">
        <label>{hi ? "Supplier Invoice / Bill No." : "Supplier Invoice / Bill No."} <span className="bp-required" aria-hidden="true">*</span><input value={billForm.invoiceNo} onChange={e => setBillForm(old => ({ ...old, invoiceNo: e.target.value }))} maxLength={80} placeholder="INV-001"/></label>
        <label>{hi ? "Bill Date" : "Bill Date"} <span className="bp-required" aria-hidden="true">*</span><input type="date" value={billForm.billDate} onChange={e => setBillForm(old => ({ ...old, billDate: e.target.value }))}/></label>
        <label>{hi ? "Calculated Block Valuation (₹)" : "Calculated Block Valuation (₹)"}<input type="number" value={billValuation.toFixed(2)} readOnly aria-readonly="true"/></label>
        <label>{billForm.gstInclusive ? (hi ? "Invoice राशि (GST सहित ₹)" : "Invoice Amount incl. GST (₹)") : (hi ? "Actual Invoice Taxable Amount (₹)" : "Actual Invoice Taxable Amount (₹)")} <span className="bp-required" aria-hidden="true">*</span><input type="number" min="0.01" step="0.01" value={billForm.taxableAmount} onChange={e => setBillForm(old => ({ ...old, taxableAmount: e.target.value }))} required/><small>{hi ? "Supplier invoice के अनुसार दर्ज करें; calculated valuation से अंतर नीचे दिखेगा।" : "Enter the supplier invoice taxable value; variance from calculated block valuation is shown below."}</small></label><label className="bp-checkbox-label"><input type="checkbox" checked={!!billForm.gstInclusive} onChange={e => setBillForm(old => ({ ...old, gstInclusive: e.target.checked }))}/>{hi ? "राशि में GST शामिल है" : "Amount includes GST"}</label><label>{hi ? "Discount (₹)" : "Discount (₹)"}<input type="number" min="0" step="0.01" value={billForm.discount || "0"} onChange={e => setBillForm(old => ({ ...old, discount: e.target.value }))}/></label><label>{hi ? "Round Off (₹)" : "Round Off (₹)"}<input type="number" step="0.01" value={billForm.roundOff || "0"} onChange={e => setBillForm(old => ({ ...old, roundOff: e.target.value }))}/></label>
        <label>GST Calculation<select value={billForm.gstMode || "rate"} onChange={e => setBillForm(old => ({ ...old, gstMode: e.target.value as "rate" | "manual", gstInclusive: e.target.value === "manual" ? false : old.gstInclusive }))}><option value="rate">Calculate by GST %</option><option value="manual">Enter GST amount manually</option></select></label>{(billForm.gstMode || "rate") === "manual" ? <label>GST Amount (₹)<input type="number" min="0" step="0.01" value={billForm.gstAmount || "0"} onChange={e => setBillForm(old => ({ ...old, gstAmount: e.target.value }))}/></label> : <label>GST Rate (%)<input type="number" min="0" max="100" step="0.01" value={billForm.gstRate} onChange={e => setBillForm(old => ({ ...old, gstRate: e.target.value }))}/></label>}
        <label>GST Treatment<select value={billForm.gstTreatment || "taxable"} onChange={e => setBillForm(old => ({ ...old, gstTreatment: e.target.value as GstTreatment }))}><option value="taxable">Taxable</option><option value="exempt">Exempt</option><option value="zero_rated">Zero Rated</option><option value="composition">Composition</option></select></label>
        <label>ITC Eligible<select value={billForm.itcEligible === false ? "no" : "yes"} onChange={e => setBillForm(old => ({ ...old, itcEligible: e.target.value === "yes" }))}><option value="yes">Yes</option><option value="no">No</option></select></label>
        <label>TDS Rate (%)<input type="number" min="0" max="100" step="0.01" value={billForm.tdsRate || "0"} onChange={e => setBillForm(old => ({ ...old, tdsRate: e.target.value }))}/></label>
        <label>TDS Section<input value={billForm.tdsSection || ""} onChange={e => setBillForm(old => ({ ...old, tdsSection: e.target.value }))}/></label>
        <label>E-Way Bill No.<input value={billForm.ewayBillNo || ""} onChange={e => setBillForm(old => ({ ...old, ewayBillNo: e.target.value }))}/></label>
        <label>Own Truck Freight (₹)<input type="number" min="0" step="0.01" value={billForm.ownTruckFreight || "0"} onChange={e => setBillForm(old => ({ ...old, ownTruckFreight: e.target.value }))}/></label>
        <label>{hi ? "Freight Billing" : "Freight Billing"}<select value={billForm.freightMode || "purchase_bill"} onChange={e => setBillForm(old => ({ ...old, freightMode: e.target.value as "purchase_bill" | "transporter_bill" }))}><option value="purchase_bill">Included in Purchase Bill</option><option value="transporter_bill">Separate Transporter Bill (separate payable)</option></select></label>
        {billForm.freightMode === "transporter_bill" && <><label>{hi ? "Transporter Bill No." : "Transporter Bill No."} <span className="bp-required" aria-hidden="true">*</span><input value={billForm.transporterBillNo || ""} onChange={e => setBillForm(old => ({ ...old, transporterBillNo: e.target.value }))} maxLength={80}/></label><label>{hi ? "Transporter / फर्म का नाम" : "Transporter / Firm Name"}<input value={billForm.transporterName || ""} onChange={e => setBillForm(old => ({ ...old, transporterName: e.target.value }))} maxLength={120} placeholder="Transporter name"/></label></>}
        <label>{hi ? "Transport Rate (₹ / TON / KM)" : "Transport Rate (₹ / TON / KM)"}<input type="number" min="0" step="0.01" value={billForm.freightRate || "0"} onChange={e => setBillForm(old => ({ ...old, freightRate: e.target.value, freight: "0" }))}/></label>
        <label>{hi ? "Transport Distance (KM)" : "Transport Distance (KM)"}<input type="number" min="0" step="0.1" value={billForm.transportKm || "0"} onChange={e => setBillForm(old => ({ ...old, transportKm: e.target.value }))}/><small>{hi ? "किराया प्रति KM के हिसाब से है तो कुल दूरी (KM) भरें। यदि किराया केवल प्रति TON तय है और दूरी के हिसाब से नहीं है, तो 0 या खाली छोड़ें।" : "Enter the total distance (KM) only when the transporter charges per KM. If the fare is fixed per TON and does not depend on distance, leave this as 0 or blank."}</small></label><label>{hi ? "Calculated Freight Amount (₹)" : "Calculated Freight Amount (₹)"}<input type="text" readOnly aria-readonly="true" value={computedFreight.toFixed(2)}/><small>{hi ? "यह राशि कुल ब्लॉक TON × Transport Rate × KM से अपने-आप निकलेगी। KM खाली/0 होने पर केवल TON × Rate लगेगा।" : "Calculated automatically: total block TON × transport rate × KM. If KM is blank/0, only TON × rate is used."}</small></label>
        <label>{hi ? "Loading (₹)" : "Loading (₹)"}<input type="number" min="0" step="0.01" value={billForm.loadingExpense} onChange={e => setBillForm(old => ({ ...old, loadingExpense: e.target.value }))}/></label>
        <label>{hi ? "Royalty Rate (₹ / TON)" : "Royalty Rate (₹ / TON)"}<input type="number" min="0" step="0.01" value={billForm.royaltyRate || "0"} onChange={e => setBillForm(old => ({ ...old, royaltyRate: e.target.value }))}/></label>
        <label>{hi ? "अन्य खर्च (₹)" : "Other Expenses (₹)"}<input type="number" min="0" step="0.01" value={billForm.otherExpense} onChange={e => setBillForm(old => ({ ...old, otherExpense: e.target.value }))}/></label>
        <label className="full-width">{hi ? "नोट्स / बिल संदर्भ" : "Notes / Bill Reference"}<textarea rows={2} maxLength={500} value={billForm.notes} onChange={e => setBillForm(old => ({ ...old, notes: e.target.value }))}/></label>
      </div>
      <div className="bp-bill-summary"><span>{hi ? "Block valuation" : "Block valuation"}<strong>₹{billValuation.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Actual taxable bill" : "Actual taxable bill"}<strong>₹{billBase.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Valuation से अंतर" : "Variance vs valuation"}<strong className={Math.abs(billBase - billValuation) > 0.005 ? "bp-variance" : ""}>{money(billBase - billValuation)}</strong></span><span>{hi ? "GST amount" : "GST amount"}<strong>₹{billGst.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Invoice total" : "Invoice total"}<strong>₹{billInvoiceTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Supplier Payable" : "Supplier Payable"}<strong>₹{billStat.supplierPayable.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Transporter Payable" : "Transporter Payable"}<strong>₹{billStat.transporterPayable.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Royalty Amount" : "Royalty Amount"}<strong>₹{computedRoyalty.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Transport Amount" : "Transport Amount"}<strong>₹{computedFreight.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Own Truck Freight" : "Own Truck Freight"}<strong>₹{(Number(billForm.ownTruckFreight) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "कुल अतिरिक्त खर्च" : "Total additional expenses"}<strong>₹{billExpenses.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Landed Cost (GST से पहले)" : "Landed cost (before GST)"}<strong>₹{billCostBeforeGst.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span className="bp-bill-grand-total">{hi ? "कुल लागत (GST व अतिरिक्त खर्च सहित)" : "Total Cost (GST & expenses included)"}<strong>₹{billLandedTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span></div>
      {billDraft && (() => { const breakdown = calculateBlockChargeBreakdown(billDraft.blocks.map(block => ({ id: block.id, weightTon: Number(block.weightTon), negotiatedRate: billTotalTon > 0 ? billStat.taxableAfterDiscount / billTotalTon : Number(billDraft.rate) })), effectiveGstRateFromAmount(billStat.taxableAfterDiscount, billStat.gst), Number(billForm.royaltyRate) || 0, Number(billForm.freightRate) || 0, Number(billForm.transportKm) || 0, flatBlockPurchaseSharedExpenses({ freightAmount: Number(billForm.freight) || 0, freightRate: Number(billForm.freightRate) || 0, royaltyAmount: Number(billForm.royalty) || 0, royaltyRate: Number(billForm.royaltyRate) || 0, loadingExpense: Number(billForm.loadingExpense) || 0, otherExpense: Number(billForm.otherExpense) || 0, ownTruckFreight: Number(billForm.ownTruckFreight) || 0 })); return <section className="bp-trip-allocation"><h3>{hi ? "ब्लॉक-वार वास्तविक Landed Cost" : "Block-wise Landed Cost Breakup"}</h3><p>{hi ? `गाड़ी ${billDraft.vehicleNo || "नंबर दर्ज नहीं"} · साझा खर्च इसी खरीद/ट्रिप के ब्लॉकों में TON के अनुपात से` : `Vehicle ${billDraft.vehicleNo || "not recorded"} · shared expenses are allocated by TON within this purchase trip`}</p>{breakdown.valid ? <><div className="bp-block-table-wrap"><table className="module-table bp-landed-table"><thead><tr><th>Block ID</th><th>Weight TON</th><th>Purchase Value</th><th>GST (separate)</th><th>Royalty</th><th>Transport</th><th>Other Share</th><th>Landed Cost</th><th>Landed ₹ / TON</th></tr></thead><tbody>{breakdown.rows.map(item => { const block = billDraft.blocks.find(row => row.id === item.id)!; return <tr key={item.id}><td>{block.permanentBlockId || block.id}</td><td>{item.weightTon.toFixed(3)}</td><td>{money(item.purchaseValue)}</td><td>{money(item.gst)}</td><td>{money(item.royalty)}</td><td>{money(item.transport)}</td><td>{money(item.otherExpense)}</td><td><strong>{money(item.landedCost)}</strong></td><td>{money(item.landedCostPerTon)}</td></tr>; })}</tbody><tfoot><tr><th colSpan={2}>Total</th><th>{money(breakdown.totals.purchaseValue)}</th><th>{money(breakdown.totals.gst)}</th><th>{money(breakdown.totals.royalty)}</th><th>{money(breakdown.totals.transport)}</th><th>{money(breakdown.totals.otherExpense)}</th><th>{money(breakdown.totals.landedCost)}</th><th>—</th></tr></tfoot></table></div><p className="bp-inline-notice">GST is shown separately and excluded from inventory landed cost. Transport is included in block landed cost even when its bill is recorded separately.</p></> : <p className="bp-inline-notice">{hi ? "प्रत्येक ब्लॉक का वैध TON वजन दर्ज करने के बाद लागत का बँटवारा होगा।" : "Enter a valid TON weight for every block to calculate the breakup."}</p>}</section>; })()}
      
      {billNotice && <p className="bp-inline-notice" role="alert">{billNotice}</p>}
      <p className="bp-measurement-footnote">{hi ? "GST discount के बाद taxable amount पर calculate होगा। Royalty = कुल TON × Royalty Rate और Transport = कुल TON × Transport Rate × KM; KM खाली/0 होने पर कुल TON × Rate। Freight amount अपने-आप calculate होगा। यदि freight/loading/royalty पहले से supplier invoice या negotiated rate में शामिल हैं तो उन्हें दोबारा दर्ज न करें। Bill स्थानीय accounting/ledger में JV पोस्ट करेगा।" : "GST is calculated on the taxable amount after discount. Royalty = total TON × royalty rate; transport = total TON × transport rate × KM; when KM is blank/0, total TON × rate. Freight is calculated automatically and counted once: in the supplier bill or as a separate transporter bill. Do not duplicate freight/loading/royalty already included in the negotiated rate or invoice. The bill posts JV entries to the local accounting/ledger."}</p>
    </Modal>}
    {phase2Draft && <PurchasePhase2Panel language={language} role={role} draft={phase2Draft} allDrafts={drafts} onClose={() => setPhase2Id(null)} onSave={savePhase2} />}
    {submitSummary && <Modal className="bp-submit-summary-modal" title={hi ? `खरीद ${submitSummary.draftId} सबमिट हुई` : `Purchase ${submitSummary.draftId} submitted`} description={hi ? "इस submit से बनी entries और बाकी pending entries" : "Entries created by this submit and entries still pending"} labelledBy="bp-submit-summary-title" describedBy="bp-submit-summary-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={() => setSubmitSummary(null)} footer={<><button type="button" className="secondary-btn" onClick={() => setSubmitSummary(null)}>{hi ? "बंद करें" : "Close"}</button>{submitSummary.actionKind && <button type="button" className="primary-btn" onClick={() => { const row = drafts.find(item => item.id === submitSummary.draftId); setSubmitSummary(null); if (!row) return; if (submitSummary.actionKind === "inward") edit(row); else if (submitSummary.actionKind === "bill") openBill(row); else openPayments(row); }}>{submitSummary.actionKind === "inward" ? (hi ? "Inward करें" : "Do Inward") : submitSummary.actionKind === "bill" ? (hi ? "Bill जोड़ें" : "Add Bill") : (hi ? "Payment करें" : "Record Payment")}</button>}</>}>
      <div className="bp-submit-summary">
        <h3>{hi ? "इस submit से बनी entries" : "Entries created by this submit"}</h3>
        <ul>{submitSummary.created.map(line => <li key={line}>✅ {line}</li>)}</ul>
        {submitSummary.already.length > 0 && <><h3>{hi ? "पहले से बनी हुई entries" : "Entries already created"}</h3><ul>{submitSummary.already.map(line => <li key={line}>✅ {line}</li>)}</ul></>}
        <h3>{hi ? "अभी बाकी entries" : "Entries still pending"}</h3>
        {submitSummary.pending.length ? <ul>{submitSummary.pending.map(line => <li key={line}>⏳ {line}</li>)}</ul> : <p>✅ {hi ? "सारी मुख्य entries complete हैं।" : "All main entries are complete."}</p>}
      </div>
    </Modal>}
    {helpTopic && <Modal className="bp-help-modal" title={helpTopic === "draft" ? (hi ? "खरीद ड्राफ्ट — मदद" : "Purchase Draft — Help") : helpTopic === "bill" ? (hi ? "Supplier Bill — मदद" : "Supplier Bill — Help") : (hi ? "भुगतान — मदद" : "Payment — Help")} description={hi ? "इस window की simple jaankari" : "Simple guide to this window"} labelledBy="bp-help-title" describedBy="bp-help-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={() => setHelpTopic(null)} footer={<button type="button" className="primary-btn" onClick={() => setHelpTopic(null)}>{hi ? "ठीक है" : "OK"}</button>}>
      <div className="bp-submit-summary">
        {helpTopic === "draft" && <>
          <p>{hi ? "यहाँ खरीद की जानकारी और blocks दर्ज होते हैं। Draft save करने से सिर्फ draft बनता है — stock या accounting me kuch nahi jata।" : "Purchase details and blocks are recorded here. Saving a draft only creates the draft — no stock or accounting entry yet."}</p>
          <h3>{hi ? "मुख्य fields" : "Main fields"}</h3>
          <ul>
            <li>{hi ? "Supplier = granite dene wala; Granite = patthar ka type; Rate = ₹ per TON; Vehicle = gaadi/trip number।" : "Supplier = who sells the granite; Granite = stone type; Rate = ₹ per TON; Vehicle = truck/trip number."}</li>
            <li>{hi ? "Block: L×W×H (feet) se CFT auto banta hai; Weight (TON) har block ka alag daalein।" : "Block: CFT auto-calculates from L×W×H (feet); enter each block's weight (TON)."}</li>
            <li>{hi ? "Weighment: Individual = har block alag; Truck = gross − tare = net, blocks ka total usse match hona chahiye।" : "Weighment: Individual = per block; Truck = gross − tare = net, block total must match it."}</li>
          </ul>
          <h3>{hi ? "Inward (Step 5, isi window me)" : "Inward (Step 5, in this window)"}</h3>
          <ul>
            <li>{hi ? "Blocks select karke Inward karein → har block ko BLK permanent ID milti hai, Block Yard me stock judta hai (Available) aur Inventory Movement entry banti hai।" : "Select blocks and inward them → each gets a permanent BLK ID, stock is added in Block Yard (Available) and an Inventory Movement entry is posted."}</li>
            <li>{hi ? "Reject/Hold quality wale blocks inward nahi hote। Kuch blocks pehle, baaki baad me inward ho sakte hain (partial)।" : "Reject/Hold blocks cannot be inwarded. Some blocks can be inwarded now, rest later (partial)."}</li>
            <li>{hi ? "Ek baar inward hue block edit/delete nahi ho sakte — unka stock pehle se ban chuka hota hai।" : "Once inwarded, a block cannot be edited or deleted — its stock already exists."}</li>
          </ul>
          <p>{hi ? "Agla step: Inward ke baad Supplier Bill daalein (Step 6)।" : "Next step: after inward, add the Supplier Bill (Step 6)."}</p>
        </>}
        {helpTopic === "bill" && <>
          <p>{hi ? "Supplier ka bill yahan daalte hain। Taxable amount = bina GST wali raashi।" : "Supplier's bill is entered here. Taxable amount = amount without GST."}</p>
          <ul>
            <li>{hi ? "'Amount includes GST' ON karein agar supplier ne GST jodkar total diya hai — system taxable aur GST alag nikaal dega (jaise ₹105,000 @5% → ₹1,00,000 taxable + ₹5,000 GST)।" : "Turn ON 'Amount includes GST' if supplier gave a GST-total — system splits taxable and GST (e.g. ₹105,000 @5% → ₹1,00,000 taxable + ₹5,000 GST)."}</li>
            <li>{hi ? "Discount = bill par mili chhoot; Round Off = paise ka adjust।" : "Discount = rebate on bill; Round Off = paise adjustment."}</li>
            <li>{hi ? "GST Treatment: Taxable = GST lagta hai; Exempt = GST nahi; Zero-rated/Composition = khaas cases। ITC = GST credit aapko milega ya nahi।" : "GST Treatment: Taxable = GST applies; Exempt = no GST; Zero-rated/Composition = special cases. ITC = whether you get GST credit."}</li>
            <li>{hi ? "TDS = supplier ko dene se pehle sarkar ke liye kata gaya hissa।" : "TDS = amount cut for government before paying supplier."}</li>
            <li>{hi ? "Freight: supplier bill me shamil hai, ya transporter ka alag bill hai — ek hi baar gina jayega। Own Truck Freight = apni truck ka kharcha, landed cost me judta hai lekin supplier ko dena nahi hota।" : "Freight: either included in supplier bill or transporter's separate bill — counted once. Own Truck Freight = your own truck cost, added to landed cost but not payable to supplier."}</li>
            <li>{hi ? "Bill amount calculated valuation se 20% se zyada alag ho to system pehle confirm mangega।" : "If bill amount differs from calculated valuation by more than 20%, system will ask to confirm first."}</li>
          </ul>
          <p>{hi ? "Entries: JV post hota hai (Inventory debit, Supplier credit), TDS/transporter ke alag JV, aur Block Yard me blocks ki landed cost update hoti hai।" : "Entries: a JV is posted (Inventory debit, Supplier credit), separate TDS/transporter JVs, and Block Yard landed cost is updated."}</p>
        </>}
        {helpTopic === "payment" && <>
          <p>{hi ? "Supplier ya Transporter ko diya paisa yahan record hota hai।" : "Money paid to supplier or transporter is recorded here."}</p>
          <ul>
            <li>{hi ? "Advance = bill se pehle diya paisa; baad me bill aane par usi se adjust ho jata hai।" : "Advance = money paid before the bill; later adjusted against the bill."}</li>
            <li>{hi ? "Amount bache hue outstanding se zyada nahi de sakte (advance ka case alag hai)।" : "Amount cannot exceed the outstanding balance (advance case is separate)."}</li>
            <li>{hi ? "Cash ke alawa har payment par reference number (UTR/cheque) zaroori hai।" : "For non-cash payments, a reference number (UTR/cheque) is required."}</li>
            <li>{hi ? "₹1 lakh se zyada ke payment par approval bell me jata hai taaki owner dekh sake।" : "Payments above ₹1 lakh go to the approval bell so the owner can review."}</li>
          </ul>
          <p>{hi ? "Entry: PY voucher banta hai (Supplier khaata debit, Cash/Bank credit) aur Ledger/Journal update hote hain।" : "Entry: a PY voucher is posted (Supplier account debit, Cash/Bank credit), Ledger and Journal are updated."}</p>
        </>}
      </div>
    </Modal>}
  </div>;
} 
