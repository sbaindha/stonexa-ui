import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Boxes, Plus, Save, Pencil, Trash2, Search, CircleAlert } from "lucide-react";
import type { Language, Role } from "../types";
import { canDo, ledgerRowForVoucher, logActivity, moduleDemo, readStoredRows, writeStoredRows } from "../data";
import { blockPurchaseValue, isPaymentWithinOutstanding, supplierBillAmounts, truckWeighment, calculateBlockChargeBreakdown, purchaseGst, royaltyAmount, transportAmount, reconcilePurchaseBills, creditorOutstanding, hasDuplicatePaymentReference, accountingVoucherRow } from "../blockPurchaseCalculations";
import { hasDuplicateIds, hasDuplicateInvoice, hasDuplicatePermanentBlockIds, isBillTotalSufficientForPayments, isValidDateOnly } from "../blockPurchaseIntegrity";
import { isBlank, isFiniteNumber, isNonNegativeNumber, isPositiveNumber, toFiniteNumber, isFutureDate, isValidVehicleNo, isValidUpiId, flagInvalid, fieldByLabel } from "../validation";
import { sanitizeText } from "../security";
import { useDebouncedValue } from "../performance";
import Modal from "./Modal";
import { PageHeading, StatCard } from "./ui";

type BlockMeasurement = { id: string; supplierMark: string; length: string; width: string; height: string; weightTon: string; quality: string; photoName: string; photoDataUrl: string; notes: string; permanentBlockId?: string; inwardedAt?: string };
type SupplierBill = { freightMode?: "purchase_bill" | "transporter_bill"; transporterBillNo?: string; transporterName?: string; invoiceNo: string; billDate: string; taxableAmount: string; gstRate: string; freight: string; freightRate?: string; transportKm?: string; loadingExpense: string; royalty: string; royaltyRate?: string; otherExpense: string; notes: string; savedAt: string };
type SupplierBillForm = Omit<SupplierBill, "savedAt">;
type SupplierPayment = { id: string; date: string; amount: string; mode: "Cash" | "Bank Transfer" | "UPI" | "Cheque" | "Other"; reference: string; notes: string; savedAt: string };
type SupplierPaymentForm = Omit<SupplierPayment, "id" | "savedAt">;
type PurchaseDraft = {
  id: string; date: string; supplier: string; granite: string; location: string;
  rate: string; vehicleNo?: string; negotiatedBy: string; paymentTerms: string; loading: string;
  transport: string; notes: string; blocks: BlockMeasurement[]; weighmentMode: "individual" | "truck"; grossWeightTon: string; tareWeightTon: string; status: "Draft" | "Inwarded"; supplierBill?: SupplierBill; payments?: SupplierPayment[]; transporterPayments?: SupplierPayment[];
};
type PurchaseForm = Omit<PurchaseDraft, "id" | "status">;
const emptyBlock = (): BlockMeasurement => ({ id: `TMP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`, supplierMark: "", length: "", width: "", height: "", weightTon: "", quality: "Standard", photoName: "", photoDataUrl: "", notes: "" });
const KEY = "stonexa-block-purchase-drafts-v1";
function supplierOutstandingForBill(bill: SupplierBill | undefined, invoice: number, expenses: number, paid: number): number { return bill ? creditorOutstanding(reconcilePurchaseBills({ supplierInvoiceTotal: invoice, supplierExpenses: expenses - (Number(bill.freight) || 0), freightAmount: Number(bill.freight) || 0, freightMode: bill.freightMode || "purchase_bill", paidAmount: paid }).supplierPayable, paid) : 0; }
const emptyPaymentForm = (): SupplierPaymentForm => ({ date: localToday(), amount: "", mode: "Bank Transfer", reference: "", notes: "" });
const emptyBillForm = (): SupplierBillForm => ({ invoiceNo: "", billDate: localToday(), taxableAmount: "", gstRate: "0", freightMode: "purchase_bill", transporterBillNo: "", transporterName: "", freight: "0", freightRate: "0", transportKm: "0", loadingExpense: "0", royalty: "0", royaltyRate: "0", otherExpense: "0", notes: "" });
const emptyForm = (): PurchaseForm => ({ date: localToday(), supplier: "", granite: "", location: "Quarry", rate: "", vehicleNo: "", negotiatedBy: "", paymentTerms: "Credit", loading: "Supplier", transport: "Factory", notes: "", blocks: [], weighmentMode: "individual", grossWeightTon: "", tareWeightTon: "" });
function localToday(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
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
  const validPayments = row.payments === undefined || (Array.isArray(row.payments) && row.payments.every(payment => !!payment && typeof payment.id === "string" && typeof payment.date === "string" && typeof payment.amount === "string" && Number.isFinite(Number(payment.amount)) && Number(payment.amount) > 0 && ["Cash", "Bank Transfer", "UPI", "Cheque", "Other"].includes(payment.mode)));
  const validPurchaseDate = typeof row.date === "string" && isValidDateOnly(row.date) && !isFutureDate(row.date);
  const validBillValues = !row.supplierBill || (isValidDateOnly(row.supplierBill.billDate) && !isFutureDate(row.supplierBill.billDate)
    && [row.supplierBill.taxableAmount, row.supplierBill.gstRate, row.supplierBill.freight, row.supplierBill.loadingExpense, row.supplierBill.royalty, row.supplierBill.otherExpense].every(value => value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100000000)
    && Number(row.supplierBill.taxableAmount) > 0 && Number(row.supplierBill.gstRate) <= 100);
  const validTransporterPayments = row.transporterPayments === undefined || (Array.isArray(row.transporterPayments) && row.transporterPayments.every(payment => !!payment && typeof payment.id === "string" && typeof payment.date === "string" && typeof payment.amount === "string" && Number.isFinite(Number(payment.amount)) && Number(payment.amount) > 0 && ["Cash", "Bank Transfer", "UPI", "Cheque", "Other"].includes(payment.mode) && isValidDateOnly(payment.date) && !isFutureDate(payment.date) && typeof payment.reference === "string" && typeof payment.notes === "string" && typeof payment.savedAt === "string") && !hasDuplicateIds(row.transporterPayments.map(payment => payment.id)));
  const validPaymentDetails = (!row.payments || (row.payments.every(payment => isValidDateOnly(payment.date) && !isFutureDate(payment.date)
    && Number.isFinite(Number(payment.amount)) && Number(payment.amount) > 0
    && typeof payment.reference === "string" && typeof payment.notes === "string" && typeof payment.savedAt === "string")
    && !hasDuplicateIds(row.payments.map(payment => payment.id)))) && validTransporterPayments;
  return validText && validRate && validBlocks && validWeighment && validStatus && validBill && validPayments && validPurchaseDate && validBillValues && validPaymentDetails;
}
function isBlockMeasurement(value: unknown): value is BlockMeasurement {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<BlockMeasurement>;
  return typeof row.id === "string" && typeof row.supplierMark === "string" && typeof row.length === "string" && typeof row.width === "string" && typeof row.height === "string" && typeof row.quality === "string" && typeof row.photoName === "string" && typeof row.photoDataUrl === "string" && typeof row.notes === "string" && (row.permanentBlockId === undefined || typeof row.permanentBlockId === "string") && (row.inwardedAt === undefined || typeof row.inwardedAt === "string");
}
let droppedDraftCount = 0;
function quarantineCorrupt() { try { const raw = localStorage.getItem(KEY); if (raw) localStorage.setItem(KEY + ".corrupt-backup", raw); } catch { /* ignore */ } droppedDraftCount = 1; }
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
      accepted.push({ ...row, payments: row.payments || [], blocks: blocks.map(block => ({ ...block, weightTon: typeof block.weightTon === "string" ? block.weightTon : "" })), weighmentMode: row.weighmentMode === "truck" ? "truck" : "individual", grossWeightTon: typeof row.grossWeightTon === "string" ? row.grossWeightTon : "", tareWeightTon: typeof row.tareWeightTon === "string" ? row.tareWeightTon : "" });
    }
    return accepted;
  } catch { quarantineCorrupt(); return []; }
}
function nextBlockId(rows: PurchaseDraft[], reserved: string[] = [], year?: number): string {
  const prefix = `BLK-${Number.isInteger(year) ? year : new Date().getFullYear()}-`;
  const existing = rows.flatMap(row => row.blocks || []).map(block => block.permanentBlockId || "").concat(reserved);
  const max = existing.reduce((highest, id) => {
    if (!id.startsWith(prefix)) return highest;
    const suffix = Number(id.slice(prefix.length));
    return Number.isInteger(suffix) ? Math.max(highest, suffix) : highest;
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}
function nextPurchaseId(rows: PurchaseDraft[], year?: number): string {
  const prefix = `BP-${Number.isInteger(year) ? year : new Date().getFullYear()}-`;
  const max = rows.reduce((highest, row) => {
    if (!row.id.startsWith(prefix)) return highest;
    const suffix = Number(row.id.slice(prefix.length));
    return Number.isInteger(suffix) ? Math.max(highest, suffix) : highest;
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}

const money = (value: number) => `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function BlockPurchaseWorkspace({ language, role }: { language: Language; role: Role }) {
  const hi = language === "hi";
  const [drafts, setDrafts] = useState<PurchaseDraft[]>(readDrafts);
  const [droppedCount] = useState(() => droppedDraftCount);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [reportSearch, setReportSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search); const debouncedReportSearch = useDebouncedValue(reportSearch);
  const [reportStatus, setReportStatus] = useState<"All" | "Draft" | "Inwarded">("All");
  const [form, setForm] = useState<PurchaseForm>(emptyForm);
  const [blockEntry, setBlockEntry] = useState<BlockMeasurement>(emptyBlock);
  const [blockNotice, setBlockNotice] = useState("");
  const [storageWarning, setStorageWarning] = useState(false);
  const [billEditingId, setBillEditingId] = useState<string | null>(null);
  const [billForm, setBillForm] = useState<SupplierBillForm>(emptyBillForm);
  const [billNotice, setBillNotice] = useState("");
  const [paymentEditingId, setPaymentEditingId] = useState<string | null>(null);
  const [paymentForm, setPaymentForm] = useState<SupplierPaymentForm>(emptyPaymentForm);
  const [paymentNotice, setPaymentNotice] = useState("");
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [paymentCreditor, setPaymentCreditor] = useState<"supplier" | "transporter">("supplier");
  const firstField = useRef<HTMLInputElement>(null);
  const requestCloseMain = () => { const dirty = Boolean(editingId || form.supplier.trim() || form.granite.trim() || form.rate.trim() || form.blocks.length > 0); if (dirty && !window.confirm(hi ? "बिना सेव किए बंद करें? भरे हुए बदलाव हट जाएँगे।" : "Close without saving? Your entered changes will be discarded.")) return; setOpen(false); };

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(drafts)); setStorageWarning(false); }
    catch { setStorageWarning(true); }
  }, [drafts]);
  useEffect(() => {
    if (!open) return;
    firstField.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") requestCloseMain(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, form, editingId]);
  useEffect(() => {
    if (!billEditingId) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setBillEditingId(null); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [billEditingId]);
  useEffect(() => {
    if (!paymentEditingId) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setPaymentEditingId(null); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paymentEditingId]);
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
    if (!q) return drafts;
    return drafts.filter(row => [row.id, row.date, row.supplier, row.granite, row.location].some(value => value.toLocaleLowerCase().includes(q)));
  }, [drafts, debouncedSearch]);
  
  const reportRows = useMemo(() => {
    const q = debouncedReportSearch.trim().toLocaleLowerCase();
    return drafts.filter(row => (reportStatus === "All" || row.status === reportStatus) && (!q || [row.id, row.supplier, row.granite, row.location, row.supplierBill?.invoiceNo || ""].some(value => value.toLocaleLowerCase().includes(q))));
  }, [drafts, debouncedReportSearch, reportStatus]);
  const averageRate = useMemo(() => reportRows.length ? reportRows.reduce((sum, row) => sum + Number(row.rate), 0) / reportRows.length : 0, [reportRows]);
  const reportTotals = useMemo(() => reportRows.reduce((totals, row) => {
    const ton = (row.blocks || []).reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0);
    const valuation = blockPurchaseValue(ton, Number(row.rate) || 0);
    const bill = row.supplierBill;
    const billAmounts = bill ? supplierBillAmounts({ taxableAmount: Number(bill.taxableAmount) || 0, gstRate: Number(bill.gstRate) || 0, freight: Number(bill.freight) || 0, loadingExpense: Number(bill.loadingExpense) || 0, royalty: Number(bill.royalty) || 0, otherExpense: Number(bill.otherExpense) || 0 }) : null;
    const invoice = billAmounts?.invoiceTotal || 0;
    const expenses = billAmounts?.expenses || 0;
    const displayExpenses = bill && bill.freightMode === "transporter_bill" ? Math.max(0, expenses - (Number(bill.freight) || 0)) : expenses;
    const paid = (row.payments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
    totals.blocks += row.blocks?.length || 0; totals.ton += ton; totals.valuation += valuation; totals.invoice += invoice; totals.expenses += displayExpenses; totals.paid += paid; totals.outstanding += supplierOutstandingForBill(bill, invoice, expenses, paid);
    return totals;
  }, { blocks: 0, ton: 0, valuation: 0, invoice: 0, expenses: 0, paid: 0, outstanding: 0 }), [reportRows]);
  const supplierReportRows = useMemo(() => {
    const grouped = new Map<string, { supplier: string; purchases: number; blocks: number; ton: number; valuation: number; paid: number; outstanding: number }>();
    reportRows.forEach(row => {
      const displaySupplier = row.supplier.trim() || "Unspecified";
      const key = displaySupplier.toLocaleLowerCase();
      const item = grouped.get(key) || { supplier: displaySupplier, purchases: 0, blocks: 0, ton: 0, valuation: 0, paid: 0, outstanding: 0 };
      const ton = row.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0);
      const bill = row.supplierBill;
      const billAmounts = bill ? supplierBillAmounts({ taxableAmount: Number(bill.taxableAmount) || 0, gstRate: Number(bill.gstRate) || 0, freight: Number(bill.freight) || 0, loadingExpense: Number(bill.loadingExpense) || 0, royalty: Number(bill.royalty) || 0, otherExpense: Number(bill.otherExpense) || 0 }) : null;
      const invoice = billAmounts?.invoiceTotal || 0;
      const expenses = billAmounts?.expenses || 0;
      const paid = (row.payments || []).reduce((sum,payment)=>sum+Number(payment.amount||0),0);
      item.purchases += 1; item.blocks += row.blocks.length; item.ton += ton; item.valuation += blockPurchaseValue(ton, Number(row.rate)); item.paid += paid; item.outstanding += supplierOutstandingForBill(bill, invoice, expenses, paid); grouped.set(key,item);
    });
    return [...grouped.values()].sort((a,b)=>a.supplier.localeCompare(b.supplier));
  }, [reportRows]);
  const exportCsv = (kind: "purchase" | "blocks") => {
    const escapeCsv = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows: string[][] = kind === "purchase" ? [
      ["Purchase No", "Date", "Supplier", "Granite", "Location", "Status", "Rate INR per TON", "Block Count", "Weight TON", "Block Valuation INR", "Invoice Total INR", "Additional Expenses INR", "Paid INR", "Outstanding INR"],
      ...reportRows.map(row => { const ton = row.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0); const valuation = blockPurchaseValue(ton, Number(row.rate)); const bill = row.supplierBill; const billAmounts = bill ? supplierBillAmounts({ taxableAmount: Number(bill.taxableAmount) || 0, gstRate: Number(bill.gstRate) || 0, freight: Number(bill.freight) || 0, loadingExpense: Number(bill.loadingExpense) || 0, royalty: Number(bill.royalty) || 0, otherExpense: Number(bill.otherExpense) || 0 }) : null; const invoice = billAmounts?.invoiceTotal || 0; const expenses = billAmounts?.expenses || 0; const displayExpenses = bill && bill.freightMode === "transporter_bill" ? Math.max(0, expenses - (Number(bill.freight) || 0)) : expenses; const paid = (row.payments||[]).reduce((sum,payment)=>sum+Number(payment.amount||0),0); return [row.id,row.date,row.supplier,row.granite,row.location,row.status,row.rate,String(row.blocks.length),ton.toFixed(3),valuation.toFixed(2),invoice.toFixed(2),displayExpenses.toFixed(2),paid.toFixed(2),supplierOutstandingForBill(bill, invoice, expenses, paid).toFixed(2)]; })
    ] : [
      ["Purchase No", "Permanent Block ID", "Temporary ID", "Supplier", "Granite", "Supplier Mark", "Length FT", "Width FT", "Height FT", "Volume CFT", "Weight TON", "Quality", "Inward Status"],
      ...reportRows.flatMap(row => row.blocks.map(block => [row.id,block.permanentBlockId || "",block.id,row.supplier,row.granite,block.supplierMark,block.length,block.width,block.height,(Number(block.length)*Number(block.width)*Number(block.height)).toFixed(2),block.weightTon,block.quality,row.status]))
    ];
    const csv = "\uFEFF" + rows.map(row => row.map(escapeCsv).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = kind === "purchase" ? "stonexa-purchase-report.csv" : "stonexa-block-wise-report.csv"; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const truckCheck = truckWeighment(Number(form.grossWeightTon), Number(form.tareWeightTon), form.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0));
  const truckNet = truckCheck.netTon;
  const allocatedTon = form.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0);
  const measuredTon = form.weighmentMode === "truck" ? allocatedTon : form.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0);
  const purchaseValue = blockPurchaseValue(measuredTon, Number(form.rate) || 0);
  const billDraft = drafts.find(row => row.id === billEditingId);
  const billValuation = billDraft ? billDraft.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0) * Number(billDraft.rate), 0) : 0;
  const billTotalTon = billDraft ? billDraft.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0), 0) : 0;
  const billBase = billValuation;
  const billGst = billDraft ? purchaseGst(billTotalTon, Number(billDraft.rate) || 0, Number(billForm.gstRate) || 0) : 0;
  const computedRoyalty = royaltyAmount(billTotalTon, Number(billForm.royaltyRate) || 0);
  const computedFreight = transportAmount(billTotalTon, Number(billForm.freightRate) || 0, Number(billForm.transportKm) || 0);
  const billAmounts = supplierBillAmounts({ taxableAmount: billBase, gstRate: Number(billForm.gstRate) || 0, freight: billForm.freightMode === "transporter_bill" ? 0 : computedFreight, loadingExpense: Number(billForm.loadingExpense) || 0, royalty: computedRoyalty, otherExpense: Number(billForm.otherExpense) || 0 });
  const billInvoiceTotal = billAmounts.invoiceTotal;
  const billExpenses = computedFreight + (Number(billForm.loadingExpense) || 0) + computedRoyalty + (Number(billForm.otherExpense) || 0);
  const billLandedTotal = billAmounts.invoiceTotal + billExpenses;
  const billCostBeforeGst = billBase + billExpenses;
  const openBill = (row: PurchaseDraft) => {
    if (!canDo(role, "purchase", "add") || row.status !== "Inwarded") {
      setNotice(hi ? "Supplier Bill बदलने की अनुमति नहीं है या खरीद inward नहीं हुई है।" : "You cannot edit this bill, or the purchase is not inwarded."); return;
    }
    setBillEditingId(row.id);
    setBillForm(row.supplierBill ? { invoiceNo: row.supplierBill.invoiceNo, billDate: row.supplierBill.billDate, taxableAmount: row.supplierBill.taxableAmount, gstRate: row.supplierBill.gstRate, freight: row.supplierBill.freight, freightRate: row.supplierBill.freightRate || "0", transportKm: row.supplierBill.transportKm || "0", royaltyRate: row.supplierBill.royaltyRate || "0", freightMode: row.supplierBill.freightMode || "purchase_bill", transporterBillNo: row.supplierBill.transporterBillNo || "", transporterName: row.supplierBill.transporterName || "", loadingExpense: row.supplierBill.loadingExpense, royalty: row.supplierBill.royalty, otherExpense: row.supplierBill.otherExpense, notes: row.supplierBill.notes } : { ...emptyBillForm(), taxableAmount: String(row.blocks.reduce((sum, block) => sum + (Number(block.weightTon) || 0) * Number(row.rate), 0)) });
    setBillNotice("");
  };
  const paymentDraft = drafts.find(row => row.id === paymentEditingId);
  const paymentPaid = paymentDraft?.payments?.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0) || 0;
  const paymentReconciliation = paymentDraft?.supplierBill ? reconcilePurchaseBills({
    supplierInvoiceTotal: supplierBillAmounts({ taxableAmount: Number(paymentDraft.supplierBill.taxableAmount) || 0, gstRate: Number(paymentDraft.supplierBill.gstRate) || 0 }).invoiceTotal,
    supplierExpenses: (Number(paymentDraft.supplierBill.loadingExpense) || 0) + (Number(paymentDraft.supplierBill.royalty) || 0) + (Number(paymentDraft.supplierBill.otherExpense) || 0),
    freightAmount: Number(paymentDraft.supplierBill.freight) || 0,
    freightMode: paymentDraft.supplierBill.freightMode || "purchase_bill",
    paidAmount: paymentPaid,
  }) : null;
  const supplierPaymentOutstanding = creditorOutstanding(paymentReconciliation?.supplierPayable ?? 0, paymentPaid);
  const transporterPaid = paymentDraft?.transporterPayments?.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0) || 0;
  const transporterPaymentOutstanding = creditorOutstanding(paymentReconciliation?.transporterPayable ?? 0, transporterPaid);
  const activePayments = paymentCreditor === "supplier" ? (paymentDraft?.payments || []) : (paymentDraft?.transporterPayments || []);
  const activeOutstanding = paymentCreditor === "supplier" ? supplierPaymentOutstanding : transporterPaymentOutstanding;
  const activePaid = paymentCreditor === "supplier" ? paymentPaid : transporterPaid;
  const openPayments = (row: PurchaseDraft) => {
    if (!canDo(role, "purchase", "add") || row.status !== "Inwarded" || !row.supplierBill) {
      setNotice(hi ? "भुगतान दर्ज करने से पहले inward और Supplier Bill आवश्यक है।" : "An inwarded purchase and supplier bill are required before recording payment."); return;
    }
    setPaymentEditingId(row.id); setPaymentForm(emptyPaymentForm()); setPaymentCreditor("supplier"); setPaymentNotice(""); setEditingPaymentId(null);
  };
  const startEditPayment = (payment: SupplierPayment) => { setPaymentForm({ date: payment.date, amount: String(Number(payment.amount) || ""), mode: payment.mode, reference: payment.reference, notes: payment.notes }); setEditingPaymentId(payment.id); setPaymentNotice(""); };
  const postVoucher = (prefix: string, party: string, description: string, amount: number, mode: string, date: string) => { const storedAcc = readStoredRows("stonexa-module-accounting-v1"); const accRows = storedAcc.length ? storedAcc : (moduleDemo.accounting?.rows ?? []).map(r => [...r]); const vr = accountingVoucherRow(accRows, prefix, party, description, amount, mode, date); if (!vr) return; writeStoredRows("stonexa-module-accounting-v1", [...accRows, vr]); const storedLed = readStoredRows("stonexa-module-ledger-v1"); const ledRows = storedLed.length ? storedLed : (moduleDemo.ledger?.rows ?? []).map(r => [...r]); const lr = ledgerRowForVoucher(ledRows, vr); if (lr) writeStoredRows("stonexa-module-ledger-v1", [...ledRows, lr]); };
  const savePayment = () => {
    if (!canDo(role, "purchase", "add")) { setPaymentNotice(hi ? "आपको भुगतान दर्ज करने की अनुमति नहीं है।" : "You do not have permission to record payments."); return; }
    if (!paymentEditingId || !paymentDraft || paymentDraft.status !== "Inwarded" || !paymentDraft.supplierBill) return;
    const amount = Number(paymentForm.amount);
    const outstanding = paymentCreditor === "supplier" ? supplierPaymentOutstanding : transporterPaymentOutstanding;
    const editingOld = editingPaymentId ? ((paymentCreditor === "supplier" ? (paymentDraft.payments || []) : (paymentDraft.transporterPayments || [])).find(item => item.id === editingPaymentId) || null) : null;
    const outstandingLimit = editingOld ? outstanding + (Number(editingOld.amount) || 0) : outstanding;
    if (!isValidDateOnly(paymentForm.date) || isFutureDate(paymentForm.date) || isBlank(paymentForm.amount) || !isFiniteNumber(amount) || !isPaymentWithinOutstanding(amount, outstandingLimit) || !["Cash", "Bank Transfer", "UPI", "Cheque", "Other"].includes(paymentForm.mode)) {
      setPaymentNotice(hi ? "मान्य भुगतान राशि दर्ज करें। राशि संबंधित creditor के बकाया से अधिक नहीं हो सकती।" : "Enter a valid payment amount. It cannot exceed this creditor's outstanding balance."); return;
    }
    const reference = paymentForm.reference.trim();
    if (paymentForm.mode !== "Cash" && !reference) { setPaymentNotice(hi ? "गैर-नकद भुगतान के लिए संदर्भ संख्या जरूरी है।" : "A transaction reference is required for non-cash payments."); return; }
    if (paymentForm.mode === "UPI" && reference.includes("@") && !isValidUpiId(reference)) { setPaymentNotice(hi ? "सही UPI ID डालें (जैसे name@okbank) या transaction reference डालें।" : "Enter a valid UPI ID (e.g. name@okbank) or a transaction reference."); return; }
    const allRefs = [...(paymentDraft.payments || []), ...(paymentDraft.transporterPayments || [])].filter(item => item.id !== editingPaymentId).map(item => item.reference);
    if (hasDuplicatePaymentReference(reference, allRefs)) { setPaymentNotice(hi ? "यह transaction reference पहले दर्ज है।" : "This transaction reference is already recorded."); return; }
    const payment: SupplierPayment = editingOld ? { ...paymentForm, id: editingOld.id, amount: amount.toFixed(2), reference: paymentForm.reference.trim(), notes: paymentForm.notes.trim(), savedAt: editingOld.savedAt } : { ...paymentForm, id: `PAY-${Date.now()}-${Math.random().toString(36).slice(2,6)}`, amount: amount.toFixed(2), reference: paymentForm.reference.trim(), notes: paymentForm.notes.trim(), savedAt: new Date().toISOString() };
    setDrafts(old => old.map(row => row.id === paymentEditingId ? (paymentCreditor === "supplier" ? { ...row, payments: editingOld ? (row.payments || []).map(item => item.id === editingOld.id ? payment : item) : [...(row.payments || []), payment] } : { ...row, transporterPayments: editingOld ? (row.transporterPayments || []).map(item => item.id === editingOld.id ? payment : item) : [...(row.transporterPayments || []), payment] }) : row));
    if (!editingOld) postVoucher("PY", paymentCreditor === "supplier" ? paymentDraft.supplier : (paymentDraft.supplierBill?.transporterName || ""), "Block purchase payment" + (reference ? " " + reference : ""), amount, paymentForm.mode, paymentForm.date);
    logActivity(paymentEditingId, `${paymentCreditor} payment recorded`);
    setEditingPaymentId(null); setPaymentForm(emptyPaymentForm()); setPaymentNotice(hi ? "भुगतान दर्ज हो गया।" : "Payment recorded. You can record another payment or close.");
  };
  const removePayment = (row: PurchaseDraft, target: "supplier" | "transporter", paymentId: string) => {
    if (!canDo(role, "purchase", "add")) return;
    if (!window.confirm(hi ? "क्या यह भुगतान हटाना चाहते हैं?" : "Remove this payment record?")) return;
    setDrafts(old => old.map(item => item.id === row.id ? { ...item, ...(target === "supplier" ? { payments: (item.payments || []).filter(payment => payment.id !== paymentId) } : { transporterPayments: (item.transporterPayments || []).filter(payment => payment.id !== paymentId) }) } : item));
    setPaymentNotice(hi ? "भुगतान हटाया गया।" : "Payment removed.");
  };
  const saveBill = () => {
    if (!canDo(role, "purchase", "add")) { setBillNotice(hi ? "आपको Supplier Bill सेव करने की अनुमति नहीं है।" : "You do not have permission to save supplier bills."); return; }
    if (!billEditingId || !billDraft || billDraft.status !== "Inwarded") return;
    const required = [billForm.gstRate, billForm.freightRate || "0", billForm.transportKm || "0", billForm.royaltyRate || "0", billForm.loadingExpense, billForm.otherExpense];
    if (isBlank(billForm.invoiceNo) || !isValidDateOnly(billForm.billDate) || isFutureDate(billForm.billDate) || required.some(value => !isNonNegativeNumber(value)) || billValuation <= 0 || toFiniteNumber(billForm.gstRate) > 100 || required.some(value => toFiniteNumber(value) > 100000000)) {
      setBillNotice(hi ? "Invoice No., Bill Date और मान्य taxable value / GST / expenses भरें।" : "Enter invoice number, bill date and valid taxable value, GST and expense amounts."); return;
    }
    const alreadyPaid = (billDraft.payments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
    const transporterAlreadyPaid = (billDraft.transporterPayments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
    if (!isBillTotalSufficientForPayments(billLandedTotal - (billForm.freightMode === "transporter_bill" ? computedFreight : 0), alreadyPaid) || (billForm.freightMode !== "transporter_bill" && transporterAlreadyPaid > 0) || (billForm.freightMode === "transporter_bill" && transporterAlreadyPaid > computedFreight + 0.005)) {
      setBillNotice(hi ? "नया Bill Total पहले दर्ज भुगतान से कम नहीं हो सकता। पहले भुगतान/बिल का मिलान करें।" : "The revised bill total cannot be lower than payments already recorded. Reconcile the bill and payments first."); return;
    }
    const duplicate = hasDuplicateInvoice(drafts.flatMap(row => row.supplierBill ? [{ id: row.id, supplier: row.supplier, invoiceNo: row.supplierBill.invoiceNo }] : []), billEditingId, billDraft.supplier, billForm.invoiceNo);
    if (duplicate) {
      setBillNotice(hi ? "इस सप्लायर का यही Invoice No. पहले से दर्ज है।" : "This supplier invoice number is already recorded for this supplier."); return;
    }
    if (billForm.freightMode === "transporter_bill" && Number(billForm.freight) > 0 && !billForm.transporterBillNo?.trim()) { setBillNotice(hi ? "अलग Transporter Bill चुनने पर उसका Bill No. भरें।" : "Enter the transporter bill number when freight is billed separately."); return; }
    const bill: SupplierBill = { ...billForm, taxableAmount: billValuation.toFixed(2), freight: computedFreight.toFixed(2), royalty: computedRoyalty.toFixed(2), invoiceNo: billForm.invoiceNo.trim(), transporterBillNo: billForm.transporterBillNo?.trim() || "", transporterName: billForm.transporterName?.trim() || "", notes: billForm.notes.trim(), savedAt: new Date().toISOString() };
    const isFirstBill = !billDraft.supplierBill;
    setDrafts(old => old.map(row => row.id === billEditingId ? { ...row, supplierBill: bill } : row));
    if (isFirstBill) { const supplierPayable = billLandedTotal - (billForm.freightMode === "transporter_bill" ? computedFreight : 0); postVoucher("JV", billDraft.supplier, "Block purchase bill " + bill.invoiceNo, supplierPayable, "Credit", billForm.billDate); if (billForm.freightMode === "transporter_bill" && computedFreight > 0 && bill.transporterName) postVoucher("JV", bill.transporterName, "Transporter freight " + (bill.transporterBillNo || bill.invoiceNo), computedFreight, "Credit", billForm.billDate); }
    logActivity(billEditingId, "supplier bill updated");
    setBillEditingId(null);
    setNotice(hi ? `Supplier Bill ${bill.invoiceNo} सेव हो गया।` : `Supplier bill ${bill.invoiceNo} saved.`);
  };
  const update = (key: keyof PurchaseForm, value: string) => setForm(old => ({ ...old, [key]: value }));
  const start = () => { setEditingId(null); setForm(emptyForm()); setBlockEntry(emptyBlock()); setBlockNotice(""); setNotice(""); setOpen(true); };
  const edit = (row: PurchaseDraft) => {
    setEditingId(row.id);
    const { id: _id, status: _status, ...values } = row;
    void _id; void _status;
    setForm({ ...emptyForm(), ...values, vehicleNo: row.vehicleNo || "", blocks: Array.isArray(row.blocks) ? row.blocks.map(block => ({ ...block, weightTon: typeof block.weightTon === "string" ? block.weightTon : "" })) : [], weighmentMode: row.weighmentMode === "truck" ? "truck" : "individual", grossWeightTon: row.grossWeightTon ?? "", tareWeightTon: row.tareWeightTon ?? "" }); setBlockEntry(emptyBlock()); setBlockNotice(""); setNotice(""); setOpen(true);
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const rate = Number(form.rate);
    const supplier = form.supplier.trim();
    const granite = form.granite.trim();
    if (!canDo(role, "purchase", "add")) { setNotice(hi ? "आपको Purchase Draft सेव करने की अनुमति नहीं है।" : "You do not have permission to save purchase drafts."); return; }
    if (!isValidDateOnly(form.date) || isFutureDate(form.date) || !supplier || !granite || isBlank(form.rate) || !isPositiveNumber(rate) || rate > 100000000) {
      setNotice(hi ? "खरीद तारीख, सप्लायर, ग्रेनाइट और मान्य Negotiated Rate भरें।" : "Enter the purchase date, supplier, granite and a valid negotiated rate."); return;
    }
    if (!isBlank(form.vehicleNo ?? "") && !isValidVehicleNo(form.vehicleNo ?? "")) { flagInvalid(fieldByLabel(document.querySelector(".bp-purchase-modal") ?? document, "Vehicle")); setNotice(hi ? "सही Vehicle No. भरें (जैसे RJ08 TX 4412) या खाली छोड़ें।" : "Enter a valid vehicle number (e.g. RJ08 TX 4412) or leave it blank."); return; }
    const hasAnyWeighment = form.blocks.some(block => block.weightTon.trim()) || form.grossWeightTon.trim() || form.tareWeightTon.trim();
    if (hasAnyWeighment) {
      if (!form.blocks.length || form.blocks.some(block => !isPositiveNumber(block.weightTon))) {
        setNotice(hi ? "हर ब्लॉक का मान्य वजन TON में दर्ज करें।" : "Enter a valid TON weight for every block."); return;
      }
      if (form.weighmentMode === "truck" && (isBlank(form.grossWeightTon) || isBlank(form.tareWeightTon) || !isFiniteNumber(truckNet) || !isPositiveNumber(form.grossWeightTon) || !isNonNegativeNumber(form.tareWeightTon) || !isPositiveNumber(truckNet) || !truckCheck.valid)) {
        setNotice(hi ? "Truck Net Weight (Gross − Tare) और Block Allocation का मिलान 0.01 TON के भीतर होना चाहिए।" : "Truck net weight (gross − tare) must reconcile with block allocations within 0.01 TON."); return;
      }
    }
    if (form.blocks.some(block => ![block.length, block.width, block.height].every(value => isPositiveNumber(value) && toFiniteNumber(value) <= 500) || (block.weightTon.trim() !== "" && (!isPositiveNumber(block.weightTon) || toFiniteNumber(block.weightTon) > 10000)))) { setNotice(hi ? "ब्लॉक माप 0 से 500 ft के बीच और वजन 10000 TON तक होना चाहिए।" : "Block dimensions must be above 0 and up to 500 ft, and block weight up to 10000 TON."); return; }
    if (hasDuplicateIds(form.blocks.map(block => block.id))) {
      setNotice(hi ? "ब्लॉक की Temporary ID दोहराई गई है।" : "Duplicate temporary block IDs detected."); return;
    }
    const normalized: PurchaseForm = { ...form, blocks: form.blocks, supplier: sanitizeText(supplier), granite: sanitizeText(granite), negotiatedBy: sanitizeText(form.negotiatedBy), notes: sanitizeText(form.notes), rate: String(rate) };
    if (editingId) {
      setDrafts(old => old.map(row => row.id === editingId ? { ...row, ...normalized } : row));
      logActivity(editingId, "updated");
      setNotice(hi ? `ड्राफ्ट ${editingId} अपडेट हुआ।` : `Draft ${editingId} updated.`);
    } else {
      const id = nextPurchaseId(drafts, Number(form.date.slice(0, 4)) || undefined);
      if (drafts.some(row => row.id.toLocaleLowerCase() === id.toLocaleLowerCase())) {
        setNotice(hi ? "Purchase ID पहले से मौजूद है। रिकॉर्ड जाँचें।" : "Purchase ID already exists. Review the stored records."); return;
      }
      setDrafts(old => [{ id, ...normalized, status: "Draft" }, ...old]);
      logActivity(id, "created");
      setNotice(hi ? `ड्राफ्ट ${id} सेव हुआ।` : `Draft ${id} saved.`);
    }
    setOpen(false); setEditingId(null);
  };
  const completeInward = () => {
    if (!canDo(role, "purchase", "approve")) {
      setNotice(hi ? "आपको Purchase Inward approve करने की अनुमति नहीं है।" : "You do not have permission to approve purchase inward.");
      return;
    }
    if (!editingId && !canDo(role, "purchase", "add")) { setNotice(hi ? "नया ड्राफ्ट बनाने की अनुमति नहीं है।" : "You do not have permission to create a new purchase draft."); return; }
    const rate = Number(form.rate);
    if (!isValidDateOnly(form.date) || isFutureDate(form.date) || isBlank(form.supplier) || isBlank(form.granite) || isBlank(form.rate) || !isPositiveNumber(rate) || rate > 100000000) {
      setNotice(hi ? "Inward से पहले खरीद की सभी अनिवार्य जानकारी और दर भरें।" : "Complete all required purchase details and a valid rate before inward."); return;
    }
    if (form.blocks.length === 0 || form.blocks.some(block => ![block.length, block.width, block.height].every(value => isPositiveNumber(value) && toFiniteNumber(value) <= 500) || !isPositiveNumber(block.weightTon) || toFiniteNumber(block.weightTon) > 10000)) {
      setNotice(hi ? "Inward के लिए हर ब्लॉक का माप और मान्य वजन TON में आवश्यक है।" : "Every block must have dimensions and a valid weight in TON before inward."); return;
    }
    if (form.weighmentMode === "truck" && (isBlank(form.grossWeightTon) || isBlank(form.tareWeightTon) || !isFiniteNumber(truckNet) || !isPositiveNumber(form.grossWeightTon) || !isNonNegativeNumber(form.tareWeightTon) || !isPositiveNumber(truckNet) || !truckCheck.valid)) {
      setNotice(hi ? "Truck Net Weight और Block Allocation का मिलान 0.01 TON के भीतर करें।" : "Reconcile truck net weight and block allocations within 0.01 TON."); return;
    }
    if (editingId && drafts.find(row => row.id === editingId)?.status === "Inwarded") {
      setNotice(hi ? "यह खरीद पहले ही inward हो चुकी है।" : "This purchase has already been inwarded."); return;
    }
    if (hasDuplicateIds(form.blocks.map(block => block.id))) {
      setNotice(hi ? "Duplicate Temporary Block ID के कारण inward रोक दिया गया।" : "Inward stopped because duplicate temporary block IDs were found."); return;
    }
    const purchaseId = editingId || nextPurchaseId(drafts, Number(form.date.slice(0, 4)) || undefined);
    const existing = drafts.find(row => row.id === purchaseId);
    const reserved: string[] = [];
    const inwardedAt = new Date().toISOString();
    const blocks = form.blocks.map(block => {
      const permanentBlockId = block.permanentBlockId || nextBlockId(drafts, reserved, Number(form.date.slice(0, 4)) || undefined);
      reserved.push(permanentBlockId);
      return { ...block, permanentBlockId, inwardedAt };
    });
    const issuedIds = drafts.filter(row => row.id !== purchaseId).flatMap(row => row.blocks.map(block => block.permanentBlockId).filter((id): id is string => !!id));
    const proposedIds = blocks.map(block => block.permanentBlockId).filter((id): id is string => !!id);
    if (hasDuplicatePermanentBlockIds(proposedIds) || proposedIds.some(id => issuedIds.some(issued => issued.toLocaleLowerCase() === id.toLocaleLowerCase()))) {
      setNotice(hi ? "Duplicate Permanent Block ID मिला। Inward रोक दिया गया है; रिकॉर्ड जाँचें।" : "Duplicate permanent Block ID detected. Inward was stopped; review the records."); return;
    }
    const normalized: PurchaseDraft = { id: purchaseId, ...form, supplier: form.supplier.trim(), granite: form.granite.trim(), negotiatedBy: form.negotiatedBy.trim(), notes: form.notes.trim(), rate: String(rate), blocks, status: "Inwarded" };
    setDrafts(old => existing ? old.map(row => row.id === purchaseId ? normalized : row) : [normalized, ...old]);
    logActivity(purchaseId, "inwarded");
    setNotice(hi ? `${purchaseId} का Inward पूरा हुआ। ${blocks.length} ब्लॉक ID जारी हुईं।` : `${purchaseId} inward completed. ${blocks.length} permanent block ID(s) assigned.`);
    setOpen(false); setEditingId(null);
  };
  const addBlock = () => {
    const length = Number(blockEntry.length), width = Number(blockEntry.width), height = Number(blockEntry.height);
    if (isBlank(blockEntry.length) || isBlank(blockEntry.width) || isBlank(blockEntry.height) || ![length, width, height].every(v => isPositiveNumber(v) && v <= 500)) {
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
  const editBlock = (block: BlockMeasurement) => { setBlockEntry({ ...block }); setBlockNotice(hi ? "माप बदलकर अपडेट करें।" : "Edit the values and update the block."); };
  const removeBlock = (block: BlockMeasurement) => {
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
  const remove = (row: PurchaseDraft) => {
    if (row.status !== "Draft" || !canDo(role, "purchase", "delete")) {
      setNotice(hi ? "केवल अनुमति प्राप्त Draft हटाया जा सकता है। Inwarded खरीद सुरक्षित रखी गई है।" : "Only an authorized draft can be deleted. Inwarded purchases are protected."); return;
    }
    if (!window.confirm(hi ? `क्या आप ${row.id} ड्राफ्ट हटाना चाहते हैं?` : `Delete purchase draft ${row.id}?`)) return;
    setDrafts(old => old.filter(item => item.id !== row.id));
    logActivity(row.id, "deleted");
    setNotice(hi ? `ड्राफ्ट ${row.id} हटाया गया।` : `Draft ${row.id} deleted.`);
  };

  const inwardReady = !isBlank(form.date) && !isFutureDate(form.date) && !isBlank(form.supplier) && !isBlank(form.granite) && isValidDateOnly(form.date) && !isBlank(form.rate) && isPositiveNumber(form.rate) && toFiniteNumber(form.rate) <= 100000000 && form.blocks.length > 0 && form.blocks.every(b => [b.length, b.width, b.height].every(v => isPositiveNumber(v) && toFiniteNumber(v) <= 500) && isPositiveNumber(b.weightTon) && toFiniteNumber(b.weightTon) <= 10000) && (form.weighmentMode !== "truck" || truckCheck.valid);
  return <div className="module-workspace block-purchase-workspace">
    <PageHeading icon={<Boxes size={14}/>} eyebrow="STONEXA / BLOCK PURCHASE" title={hi ? "ब्लॉक खरीद" : "Block Purchase"} subtitle={hi ? "TON आधारित खरीद, पहले माप और Negotiated Rate के अनुसार खरीद ड्राफ्ट बनाएँ।" : "Create purchase drafts for TON-based buying, pre-purchase measurement and negotiated rates."}><button className="primary-btn" type="button" onClick={start} disabled={!canDo(role, "purchase", "add")}><Plus size={16}/>{hi ? "नई खरीद" : "New Purchase"}</button></PageHeading>
    {storageWarning && <div className="module-notice" role="alert"><CircleAlert size={16}/>{hi ? "ब्राउज़र स्टोरेज में सेव नहीं हो पाया। इस सत्र के बाद बदलाव सुरक्षित नहीं रहेंगे।" : "Browser storage is unavailable. Changes may not persist after this session."}</div>}
    {droppedCount > 0 && <div className="module-notice" role="alert"><CircleAlert size={16}/>{hi ? `${droppedCount} सहेजा गया रिकॉर्ड लोड नहीं हो सका और छोड़ दिया गया।` : `${droppedCount} saved record(s) could not be loaded and were skipped.`}</div>}
    {notice && <div className="module-notice" role="status">{notice}</div>}
    <section className="panel bp-report-panel" aria-labelledby="bp-report-title">
      <div className="module-records-head"><div><h2 id="bp-report-title">{hi ? "Purchase Reports & Analytics" : "Block Purchase Reports & Analytics"}</h2><p>{hi ? "Purchase, Block, TON, Valuation और Supplier Outstanding का सारांश।" : "Summary of purchases, blocks, TON, valuation and supplier outstanding."}</p></div><div className="bp-report-actions"><button type="button" className="secondary-btn" disabled={!canDo(role, "purchase", "view")} onClick={() => exportCsv("purchase")}>{hi ? "Purchase CSV" : "Export Purchase CSV"}</button><button type="button" className="secondary-btn" disabled={!canDo(role, "purchase", "view")} onClick={() => exportCsv("blocks")}>{hi ? "Block CSV" : "Export Block CSV"}</button></div></div>
      <div className="bp-report-filters"><label className="block-purchase-search"><Search size={15}/><input value={reportSearch} onChange={e => setReportSearch(e.target.value)} placeholder={hi ? "सप्लायर / Purchase / Granite खोजें" : "Search supplier / granite"} aria-label="Filter purchase reports" /></label><label>{hi ? "स्थिति" : "Status"}<select value={reportStatus} onChange={e => setReportStatus(e.target.value as "All" | "Draft" | "Inwarded")}><option value="All">{hi ? "सभी" : "All statuses"}</option><option value="Draft">Draft</option><option value="Inwarded">Inwarded</option></select></label></div>
      <div className="bp-report-grid"><StatCard label={hi ? "Purchases" : "Purchases"} value={reportRows.length} foot={hi ? "फ़िल्टर के अनुसार" : "Filtered records"} /><StatCard label={hi ? "औसत Negotiated Rate" : "Average negotiated rate"} value={<>₹{averageRate.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</>} foot={hi ? "प्रति TON · फ़िल्टर किए गए रिकॉर्ड का औसत" : "Per TON · average of filtered records"} /><StatCard label={hi ? "कुल ब्लॉक" : "Total blocks"} value={reportTotals.blocks} foot={hi ? "दर्ज ब्लॉक" : "Recorded blocks"} /><StatCard label={hi ? "कुल वजन" : "Total weight"} value={<>{reportTotals.ton.toFixed(3)} TON</>} foot={hi ? "दर्ज ब्लॉक वजन" : "Recorded block weight"} /><StatCard label={hi ? "Block Valuation" : "Block valuation"} value={<>₹{reportTotals.valuation.toLocaleString("en-IN",{maximumFractionDigits:2})}</>} foot={hi ? "TON × Negotiated Rate" : "TON × negotiated rate"} /><StatCard label={hi ? "Invoice + खर्च" : "Invoice + expenses"} value={<>₹{(reportTotals.invoice+reportTotals.expenses).toLocaleString("en-IN",{maximumFractionDigits:2})}</>} foot={hi ? "दर्ज बिलों पर आधारित" : "Based on saved bills"} /><StatCard label={hi ? "Supplier Outstanding" : "Supplier outstanding"} value={<>₹{reportTotals.outstanding.toLocaleString("en-IN",{maximumFractionDigits:2})}</>} foot={hi ? "बिल + खर्च − भुगतान" : "Invoice + expenses − payments"} /></div>
      <div className="bp-supplier-report"><h3>{hi ? "Supplier-wise Purchase Summary" : "Supplier-wise Purchase Summary"}</h3><div className="bp-block-table-wrap" role="region" tabIndex={0} aria-label={hi ? "ब्लॉक विवरण की स्क्रॉल होने वाली तालिका" : "Scrollable block details table"}><table className="module-table"><thead><tr>{(hi ? ["Supplier","Purchases","Blocks","TON","Valuation (₹)","Paid (₹)","Outstanding (₹)"] : ["Supplier","Purchases","Blocks","TON","Valuation (₹)","Paid (₹)","Outstanding (₹)"]).map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{supplierReportRows.map(item => <tr key={item.supplier}><td>{item.supplier}</td><td>{item.purchases}</td><td>{item.blocks}</td><td>{item.ton.toFixed(3)}</td><td>₹{item.valuation.toLocaleString("en-IN",{maximumFractionDigits:2})}</td><td>₹{item.paid.toLocaleString("en-IN",{maximumFractionDigits:2})}</td><td>₹{item.outstanding.toLocaleString("en-IN",{maximumFractionDigits:2})}</td></tr>)}{supplierReportRows.length === 0 && <tr><td colSpan={7} className="module-no-results">{hi ? "दिखाने के लिए कोई supplier record नहीं है।" : "No supplier records to display."}</td></tr>}</tbody></table></div></div>
      <div className="module-records-foot"><span>{hi ? "रिपोर्ट वर्तमान browser-local records पर आधारित है। CSV में फ़िल्टर किए गए रिकॉर्ड export होंगे।" : "Reports use current browser-local records. CSV exports the currently filtered records."}</span><span>{hi ? "कुल भुगतान" : "Total paid"}: ₹{reportTotals.paid.toLocaleString("en-IN",{maximumFractionDigits:2})}</span></div>
    </section>
    <section className="panel module-records"><div className="module-records-head"><div><h2>Purchase Draft Register</h2><p>{hi ? "इस चरण में खरीद और Negotiation विवरण सेव होते हैं।" : "Purchase and negotiation details are saved in this step."}</p></div><label className="block-purchase-search"><Search size={15}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder={hi ? "खोजें..." : "Search drafts"} aria-label={hi ? "ड्राफ्ट खोजें" : "Search purchase drafts"}/></label></div>
      <div className="module-table-wrap"><table className="module-table bp-register-table"><thead><tr>{(hi ? ["Purchase No.","तारीख","सप्लायर","ग्रेनाइट","रेट (₹/TON)","ब्लॉक","लोकेशन","स्थिति","Supplier Bill","Paid","Outstanding","एक्शन"] : ["Purchase No.","Date","Supplier","Granite","Rate (₹/TON)","Blocks","Location","Status","Supplier Bill","Paid","Outstanding","Actions"]).map(col => <th key={col}>{col}</th>)}</tr></thead><tbody>
        {filteredDrafts.map(row => <tr key={row.id}><td>{row.id}</td><td>{row.date}</td><td>{row.supplier}</td><td>{row.granite}</td><td>₹{Number(row.rate).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td><td>{row.blocks?.length ?? 0}</td><td>{row.location}</td><td><span className={`module-status-pill ${row.status === "Inwarded" ? "is-positive" : "is-progress"}`}>{row.status === "Inwarded" ? (hi ? "Inward पूरा" : "Inwarded") : (hi ? "ड्राफ्ट" : "Draft")}</span></td><td><span className={`module-status-pill ${row.supplierBill ? "is-positive" : "is-progress"}`}>{row.supplierBill ? (hi ? "Bill सेव" : "Bill saved") : row.status === "Inwarded" ? (hi ? "Bill बाकी" : "Bill pending") : (hi ? "Inward के बाद" : "After inward")}</span></td><td>₹{(row.payments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td><td>{(() => { const bill = row.supplierBill; if (!bill) return "₹0"; const invoice = Number(bill.taxableAmount) * (1 + Number(bill.gstRate) / 100); const expenses = (Number(bill.loadingExpense) || 0) + (Number(bill.royalty) || 0) + (Number(bill.otherExpense) || 0); const freight = Number(bill.freight) || 0; const supplierPaid = (row.payments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0); const transporterPaid = (row.transporterPayments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0); const recRow = reconcilePurchaseBills({ supplierInvoiceTotal: invoice, supplierExpenses: expenses, freightAmount: freight, freightMode: bill.freightMode || "purchase_bill", paidAmount: supplierPaid }); const supOut = creditorOutstanding(recRow.supplierPayable, supplierPaid); const trOut = creditorOutstanding(recRow.transporterPayable, transporterPaid); return <>₹{supOut.toLocaleString("en-IN", { maximumFractionDigits: 2 })}{bill.freightMode === "transporter_bill" && trOut > 0 && <span className="bp-row-sub">Transporter outstanding ₹{trOut.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>}</>; })()}</td><td><div className="block-purchase-row-actions">{row.status === "Inwarded" && canDo(role, "purchase", "add") && <><button className="text-link" type="button" onClick={() => openBill(row)}><Pencil size={14}/>{hi ? "Bill" : "Bill"}</button>{row.supplierBill && <button className="text-link" type="button" onClick={() => openPayments(row)}>{hi ? "भुगतान" : "Payments"}</button>}</>}{row.status === "Draft" && canDo(role, "purchase", "add") && <button className="text-link" type="button" onClick={() => edit(row)} aria-label={`${hi ? "संपादित करें" : "Edit"} ${row.id}`}><Pencil size={14}/>{hi ? "संपादित" : "Edit"}</button>}{row.status === "Draft" && canDo(role, "purchase", "delete") && <button className="text-link danger-link" type="button" onClick={() => remove(row)} aria-label={`${hi ? "हटाएँ" : "Delete"} ${row.id}`}><Trash2 size={14}/>{hi ? "हटाएँ" : "Delete"}</button>}</div></td></tr>)}
        {filteredDrafts.length === 0 && <tr><td colSpan={12} className="module-no-results">{drafts.length === 0 ? (hi ? "अभी कोई खरीद ड्राफ्ट नहीं है। नई खरीद से शुरुआत करें।" : "No purchase drafts yet. Start with New Purchase.") : (hi ? "आपकी खोज से कोई ड्राफ्ट नहीं मिला।" : "No drafts match your search.")}</td></tr>}
      </tbody></table></div><div className="module-records-foot"><span>{hi ? "डेमो UI · डेटा केवल इसी ब्राउज़र में सेव है; सर्वर/अकाउंटिंग से कनेक्ट नहीं है।" : "Demo UI · data is stored in this browser only; not connected to server or accounting."}</span><span>{filteredDrafts.length} / {drafts.length}</span></div>
    </section>
    {open && <Modal className="bp-purchase-modal" icon={<Boxes size={20}/>} title={hi ? (editingId ? "ब्लॉक खरीद ड्राफ्ट संपादित करें" : "नई ब्लॉक खरीद") : (editingId ? "Edit Block Purchase Draft" : "New Block Purchase")} description={hi ? "खरीद की बेसिक और Negotiation जानकारी" : "Purchase basics, block measurement, weighment and valuation — saved as one draft."} labelledBy="block-purchase-dialog-title" describedBy="block-purchase-dialog-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={requestCloseMain} onSubmit={save} footer={<><span className="bp-modal-summary">{form.blocks.length} {hi ? "ब्लॉक" : "blocks"} · {measuredTon.toFixed(3)} TON · <strong>₹{purchaseValue.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong></span><span className="bp-modal-footer-actions"><button type="button" className="secondary-btn" onClick={requestCloseMain}>{hi ? "रद्द करें" : "Cancel"}</button><button type="submit" className="primary-btn"><Save size={15}/>{hi ? (editingId ? "बदलाव सेव करें" : "ड्राफ्ट सेव करें") : (editingId ? "Save Changes" : "Save Draft")}</button></span></>} footerNote={hi ? "माप इसी ड्राफ्ट के साथ सेव होंगे; Weighment और TON मूल्यांकन ड्राफ्ट में दर्ज हो सकता है; स्टॉक पोस्टिंग नहीं होती।" : "Measurements and draft weighment are saved here; no stock is posted."} headerExtra={<>
      {notice && <div className="module-notice" role="status">{notice}</div>}<nav className="bp-stepnav" aria-label={hi ? "चरण" : "Purchase steps"}>{[["bp-basics-title", "1", hi ? "बेसिक्स" : "Basics"], ["bp-measurement-title", "2", hi ? "ब्लॉक" : "Blocks"], ["bp-weighment-title", "3", hi ? "वजन" : "Weighment"], ["bp-valuation-title", "4", hi ? "मूल्य" : "Valuation"], ["bp-inward-title", "5", hi ? "Inward" : "Inward"]].map(([id, num, label]) => <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}><span className="bp-step-num" aria-hidden="true">{num}</span>{label}</button>)}</nav></>}><section className="bp-basics-section" aria-labelledby="bp-basics-title"><div className="bp-measurement-heading"><div><h3 id="bp-basics-title">{hi ? "चरण 1 · खरीद की बेसिक जानकारी" : "Step 1 · Purchase Basics"}</h3><p>{hi ? "तारीख, सप्लायर, ग्रेनाइट और Negotiated Rate दर्ज करें।" : "Date, supplier, granite and the negotiated rate."}</p></div></div><div className="master-form-grid">
        <label>{hi ? "खरीद तारीख" : "Purchase Date"} <span className="bp-required" aria-hidden="true">*</span><input ref={firstField} type="date" value={form.date} onChange={e => update("date", e.target.value)} required/></label>
        <label>{hi ? "सप्लायर" : "Supplier"} <span className="bp-required" aria-hidden="true">*</span><input value={form.supplier} onChange={e => update("supplier", e.target.value)} placeholder={hi ? "सप्लायर का नाम" : "Supplier name"} required maxLength={120}/></label>
        <label>{hi ? "ग्रेनाइट प्रकार" : "Granite Type"} <span className="bp-required" aria-hidden="true">*</span><input value={form.granite} onChange={e => update("granite", e.target.value)} placeholder={hi ? "जैसे Black Galaxy" : "e.g. Black Galaxy"} required maxLength={100}/></label>
        <label>{hi ? "खरीद स्थान" : "Purchase Location"}<select value={form.location} onChange={e => update("location", e.target.value)}><option value="Quarry">Quarry</option><option value="Supplier Yard">Supplier Yard</option><option value="Factory">Factory</option><option value="Other">Other</option></select></label>
        <label>{hi ? "Negotiated Rate (₹ / TON)" : "Negotiated Rate (₹ / TON)"} <span className="bp-required" aria-hidden="true">*</span><input type="number" min="0.01" max="100000000" step="0.01" value={form.rate} onChange={e => update("rate", e.target.value)} placeholder="e.g. 12000" required/></label>
        <label>{hi ? "गाड़ी / ट्रिप नंबर" : "Vehicle / Trip No."}<input value={form.vehicleNo || ""} onChange={e => update("vehicleNo", e.target.value)} placeholder="RJ-XX-XX-0000" maxLength={30}/></label>
        <label>{hi ? "बातचीत करने वाला" : "Negotiated By"}<input value={form.negotiatedBy} onChange={e => update("negotiatedBy", e.target.value)} maxLength={100}/></label>
        <label>{hi ? "भुगतान शर्तें" : "Payment Terms"}<select value={form.paymentTerms} onChange={e => update("paymentTerms", e.target.value)}><option value="Advance">Advance</option><option value="Immediate">Immediate</option><option value="Credit">Credit</option><option value="Part Payment">Part Payment</option></select></label>
        <label>{hi ? "लोडिंग की जिम्मेदारी" : "Loading Responsibility"}<select value={form.loading} onChange={e => update("loading", e.target.value)}><option value="Supplier">Supplier</option><option value="Factory">Factory</option><option value="Shared">Shared</option></select></label>
        <label>{hi ? "ट्रांसपोर्ट की जिम्मेदारी" : "Transport Responsibility"}<select value={form.transport} onChange={e => update("transport", e.target.value)}><option value="Supplier">Supplier</option><option value="Factory">Factory</option><option value="Shared">Shared</option></select></label>
        <label className="full-width">{hi ? "Negotiation / अन्य शर्तें" : "Negotiation / Other Terms"}<textarea value={form.notes} onChange={e => update("notes", e.target.value)} rows={3} maxLength={1000}/></label>
      </div></section>
      <section className="bp-measurement-section" aria-labelledby="bp-measurement-title">
        <div className="bp-measurement-heading"><div><h3 id="bp-measurement-title">{hi ? "चरण 2 · प्रत्येक ब्लॉक का माप" : "Step 2 · Individual Block Measurement"}</h3><p>{hi ? "खरीद से पहले फीट में माप दर्ज करें। CFT अपने-आप निकलेगा।" : "Record dimensions in feet before purchase. CFT is calculated automatically."}</p></div><span className="module-status-pill">{form.blocks.length} {hi ? "ब्लॉक" : "blocks"}</span></div>
        <div className="bp-block-form-grid">
          <label>{hi ? "Supplier Mark / पहचान" : "Supplier Mark / Reference"}<input value={blockEntry.supplierMark} onChange={e => setBlockEntry(old => ({ ...old, supplierMark: e.target.value }))} maxLength={60} placeholder={hi ? "जैसे A-01" : "e.g. A-01"}/></label>
          <label>{hi ? "लंबाई (फीट)" : "Length (ft)"} <span className="bp-required" aria-hidden="true">*</span><input type="number" min="0.01" max="500" step="0.01" value={blockEntry.length} onChange={e => setBlockEntry(old => ({ ...old, length: e.target.value }))}/></label>
          <label>{hi ? "चौड़ाई (फीट)" : "Width (ft)"} <span className="bp-required" aria-hidden="true">*</span><input type="number" min="0.01" max="500" step="0.01" value={blockEntry.width} onChange={e => setBlockEntry(old => ({ ...old, width: e.target.value }))}/></label>
          <label>{hi ? "ऊँचाई (फीट)" : "Height (ft)"} <span className="bp-required" aria-hidden="true">*</span><input type="number" min="0.01" max="500" step="0.01" value={blockEntry.height} onChange={e => setBlockEntry(old => ({ ...old, height: e.target.value }))}/></label>
          <label>{hi ? "गुणवत्ता" : "Quality"}<select value={blockEntry.quality} onChange={e => setBlockEntry(old => ({ ...old, quality: e.target.value }))}><option>Premium</option><option>Good</option><option>Standard</option><option>Commercial</option><option>Reject / Hold</option></select></label>
          <label>{hi ? "ब्लॉक फोटो (वैकल्पिक · 1 MB तक)" : "Block Photo (optional · up to 1 MB)"}<input type="file" accept="image/*" onChange={e => { attachBlockPhoto(e.target.files?.[0]); e.target.value = ""; }}/>{blockEntry.photoName && <small>{blockEntry.photoName}</small>}</label>
          {form.weighmentMode === "individual" && <label>{hi ? "ब्लॉक वजन (TON)" : "Block Weight (TON)"}<input type="number" min="0.001" max="10000" step="0.001" value={blockEntry.weightTon} onChange={e => setBlockEntry(old => ({ ...old, weightTon: e.target.value }))} placeholder="e.g. 8.250"/></label>}
          <label className="bp-block-notes">{hi ? "नोट्स" : "Notes"}<input value={blockEntry.notes} onChange={e => setBlockEntry(old => ({ ...old, notes: e.target.value }))} maxLength={250}/></label>
        </div>
        <div className="bp-cft-preview"><span>{hi ? "Calculated Volume" : "Calculated Volume"}</span><strong>{blockEntry.length && blockEntry.width && blockEntry.height && [blockEntry.length, blockEntry.width, blockEntry.height].every(v => Number.isFinite(Number(v)) && Number(v) > 0) ? (Number(blockEntry.length) * Number(blockEntry.width) * Number(blockEntry.height)).toFixed(2) + " CFT" : "—"}</strong><button type="button" className="secondary-btn" onClick={addBlock}><Plus size={14}/>{form.blocks.some(block => block.id === blockEntry.id) ? (hi ? "ब्लॉक अपडेट करें" : "Update Block") : (hi ? "ब्लॉक जोड़ें" : "Add Block")}</button></div>
        {blockNotice && <p className="bp-inline-notice" role="status">{blockNotice}</p>}
        {form.blocks.length > 0 && <div className="bp-block-table-wrap" role="region" tabIndex={0} aria-label={hi ? "ब्लॉक विवरण की स्क्रॉल होने वाली तालिका" : "Scrollable block details table"}><table className="module-table"><thead><tr>{(hi ? ["अस्थायी ID","Permanent Block ID","Supplier Mark","माप (L×W×H)","CFT","वजन (TON)","Quality","Photo","Action"] : ["Temporary ID","Permanent Block ID","Supplier Mark","Dimensions (L×W×H)","CFT","Weight (TON)","Quality","Photo","Actions"]).map(col => <th key={col}>{col}</th>)}</tr></thead><tbody>{form.blocks.map(block => <tr key={block.id}><td>{block.id}</td><td>{block.permanentBlockId || (hi ? "अभी जारी नहीं" : "Not issued yet")}</td><td>{block.supplierMark || "—"}</td><td>{block.length} × {block.width} × {block.height} ft</td><td>{(Number(block.length) * Number(block.width) * Number(block.height)).toFixed(2)}</td><td>{block.weightTon || "—"}</td><td>{block.quality}</td><td>{block.photoDataUrl ? <img src={block.photoDataUrl} alt={block.photoName || block.id} style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 6 }} /> : (block.photoName || "—")}</td><td><div className="block-purchase-row-actions"><button type="button" className="text-link" onClick={() => editBlock(block)}><Pencil size={13}/>{hi ? "बदलें" : "Edit"}</button><button type="button" className="text-link danger-link" onClick={() => removeBlock(block)}><Trash2 size={13}/>{hi ? "हटाएँ" : "Remove"}</button></div></td></tr>)}</tbody></table></div>}
        <section className="bp-weighment-section" aria-labelledby="bp-weighment-title">
          <div className="bp-measurement-heading"><div><h3 id="bp-weighment-title">{hi ? "चरण 3 · Weighment / वजन" : "Step 3 · Weighment"}</h3><p>{hi ? "वजन TON में दर्ज करें। Individual या Truck-wise तरीका चुनें।" : "Enter weights in TON. Choose individual block or truck-wise weighment."}</p></div><span className="module-status-pill">{hi ? "वैकल्पिक ड्राफ्ट चरण" : "Draft step"}</span></div>
          <div className="bp-weighment-mode"><label>{hi ? "वजन दर्ज करने का तरीका" : "Weighment method"}<select value={form.weighmentMode} onChange={e => setForm(old => ({ ...old, weighmentMode: e.target.value as "individual" | "truck" }))}><option value="individual">{hi ? "प्रत्येक ब्लॉक का अलग वजन" : "Individual block weight"}</option><option value="truck">{hi ? "Truck Gross / Tare Weight" : "Truck gross / tare weight"}</option></select></label></div>
          {form.weighmentMode === "truck" && <div className="bp-block-form-grid bp-truck-weight-grid"><label>{hi ? "Gross Weight (TON)" : "Gross Weight (TON)"}<input type="number" min="0.001" step="0.001" value={form.grossWeightTon} onChange={e => update("grossWeightTon", e.target.value)} placeholder="e.g. 42.500"/></label><label>{hi ? "Tare Weight (TON)" : "Tare Weight (TON)"}<input type="number" min="0" step="0.001" value={form.tareWeightTon} onChange={e => update("tareWeightTon", e.target.value)} placeholder="e.g. 18.200"/></label><div className="bp-net-weight"><span>Net Weight</span><strong>{form.grossWeightTon && form.tareWeightTon && truckNet > 0 ? truckNet.toFixed(3) : "—"} TON</strong></div></div>}
          {form.blocks.length > 0 && <div className="bp-allocation-table" role="region" tabIndex={0} aria-label={hi ? "ब्लॉक वजन आवंटन तालिका" : "Scrollable block weight allocation table"}><table className="module-table"><thead><tr><th>{hi ? "ब्लॉक" : "Block"}</th><th>{hi ? "आवंटित वजन (TON)" : "Allocated Weight (TON)"}</th></tr></thead><tbody>{form.blocks.map(block => <tr key={block.id}><td>{block.supplierMark || block.id}</td><td><input aria-label={`Weight for ${block.id}`} type="number" min="0.001" max="10000" step="0.001" value={block.weightTon} onChange={e => setForm(old => ({ ...old, blocks: old.blocks.map(item => item.id === block.id ? { ...item, weightTon: e.target.value } : item) }))}/></td></tr>)}</tbody></table></div>}
          <div className="bp-weighment-summary"><span>{hi ? "कुल दर्ज वजन" : "Total entered weight"}<strong>{measuredTon.toFixed(3)} TON</strong></span>{form.weighmentMode === "truck" && <span>{hi ? "Truck Net Weight" : "Truck net weight"}<strong>{Number.isFinite(truckNet) && truckNet > 0 ? truckNet.toFixed(3) : "—"} TON</strong></span>}</div>
          {form.weighmentMode === "truck" && form.grossWeightTon && form.tareWeightTon && <p className={Math.abs(allocatedTon - truckNet) <= 0.01 && truckNet > 0 ? "bp-reconcile-ok" : "bp-inline-notice"} role="status">{Math.abs(allocatedTon - truckNet) <= 0.01 && truckNet > 0 ? (hi ? "Truck Net और Block Allocation का मिलान हो गया।" : "Truck net weight reconciles with block allocations.") : (hi ? `अंतर: ${(truckNet - allocatedTon).toFixed(3)} TON — पहले मिलान करें।` : `Difference: ${(truckNet - allocatedTon).toFixed(3)} TON — reconcile before saving weighment.`)}</p>}
          <section className="bp-valuation-section" aria-labelledby="bp-valuation-title">
            <div className="bp-measurement-heading"><div><h3 id="bp-valuation-title">{hi ? "चरण 4 · ब्लॉक-वार खरीद मूल्य" : "Step 4 · Block-wise Purchase Valuation"}</h3><p>{hi ? "प्रत्येक ब्लॉक का वजन × समान Negotiated Rate से राशि निकलेगी।" : "Each block amount is calculated from its weight × the negotiated rate."}</p></div><span className="module-status-pill">₹ / TON</span></div>
            {form.blocks.length === 0 ? <p className="bp-valuation-empty">{hi ? "पहले Step 2 में ब्लॉक जोड़ें।" : "Add blocks in Step 2 to calculate valuation."}</p> : <div className="bp-valuation-table-wrap" role="region" tabIndex={0} aria-label={hi ? "ब्लॉक मूल्यांकन तालिका" : "Scrollable block valuation table"}><table className="module-table"><thead><tr>{(hi ? ["ब्लॉक","वजन (TON)","दर (₹/TON)","राशि (₹)","स्थिति"] : ["Block","Weight (TON)","Rate (₹/TON)","Amount (₹)","Status"]).map(col => <th key={col}>{col}</th>)}</tr></thead><tbody>{form.blocks.map(block => { const weight = Number(block.weightTon); const validWeight = block.weightTon.trim() !== "" && Number.isFinite(weight) && weight > 0; const amount = validWeight ? weight * (Number(form.rate) || 0) : 0; return <tr key={`valuation-${block.id}`}><td>{block.supplierMark || block.id}</td><td>{validWeight ? weight.toFixed(3) : "—"}</td><td>₹{(Number(form.rate) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td><td>{validWeight ? `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "—"}</td><td><span className={`module-status-pill ${validWeight ? "is-progress" : ""}`}>{validWeight ? (hi ? "गणना हुई" : "Calculated") : (hi ? "वजन बाकी" : "Weight pending")}</span></td></tr>; })}</tbody></table></div>}
            <div className="bp-valuation-total"><span>{hi ? "कुल दर्ज वजन" : "Total weighed quantity"}<strong>{measuredTon.toFixed(3)} TON</strong></span><span>{hi ? "Negotiated Rate" : "Negotiated rate"}<strong>₹{(Number(form.rate) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })} / TON</strong></span><span className="bp-valuation-grand-total">{hi ? "कुल अनुमानित खरीद राशि" : "Total indicative purchase amount"}<strong>₹{purchaseValue.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong></span></div>
            <p className="bp-measurement-footnote">{hi ? "यह राशि केवल ड्राफ्ट valuation है। इसमें freight, loading, royalty, GST या अन्य अतिरिक्त खर्च शामिल नहीं हैं, जब तक वे negotiated rate में शामिल न हों। Supplier bill और expense allocation अगले चरण में अलग से दर्ज होंगे।" : "This is draft valuation only. Freight, loading, royalty, GST and other additional costs are excluded unless included in the negotiated rate. Supplier bill and expense allocation will be handled separately."}</p>
          </section>
        </section>
      </section>
      <section className="bp-inward-section" aria-labelledby="bp-inward-title">
        <div className="bp-measurement-heading"><div><h3 id="bp-inward-title">{hi ? "चरण 5 · Purchase Inward & Permanent Block ID" : "Step 5 · Purchase Inward & Permanent Block ID"}</h3><p>{hi ? "सभी ब्लॉकों का माप और वजन पूरा होने पर inward confirm करें।" : "Confirm inward after dimensions and weights are complete for every block."}</p></div><span className={`module-status-pill ${editingId && drafts.find(row => row.id === editingId)?.status === "Inwarded" ? "is-positive" : "is-progress"}`}>{editingId && drafts.find(row => row.id === editingId)?.status === "Inwarded" ? (hi ? "Inwarded" : "Inwarded") : (hi ? "Pending Inward" : "Pending Inward")}</span></div>
        <div className="bp-inward-checks"><span>{form.blocks.length > 0 && form.blocks.every(block => block.length && block.width && block.height) ? "✓" : "○"} {hi ? "सभी ब्लॉकों का माप" : "Dimensions entered for all blocks"}</span><span>{form.blocks.length > 0 && form.blocks.every(block => block.weightTon.trim() && Number(block.weightTon) > 0) ? "✓" : "○"} {hi ? "सभी ब्लॉकों का वजन" : "Weight entered for all blocks"}</span>{form.weighmentMode === "truck" && <span>{truckCheck.valid ? "✓" : "○"} {hi ? "Truck reconciliation" : "Truck reconciliation"}</span>}</div>
        <p className="bp-measurement-footnote">{hi ? "Confirm करने पर BLK-YYYY-#### Permanent Block ID जारी होगी। यह केवल इस browser demo में inward status दर्ज करता है; वास्तविक warehouse stock या accounting ledger में posting नहीं होती।" : "Confirmation assigns BLK-YYYY-#### permanent block IDs. This records inward status in this browser demo only; it does not post to warehouse stock or the accounting ledger."}</p>
        <button type="button" className="primary-btn" disabled={!canDo(role, "purchase", "approve") || !inwardReady || (editingId ? drafts.find(row => row.id === editingId)?.status === "Inwarded" : false)} onClick={() => { if (window.confirm(hi ? "क्या आप इस खरीद का inward पूरा करना चाहते हैं? Permanent Block IDs जारी होंगी।" : "Complete inward for this purchase and assign permanent Block IDs?")) completeInward(); }}><Boxes size={15}/>{hi ? "Approve & Complete Inward" : "Approve & Complete Inward"}</button>
      </section>
    </Modal>}
    {paymentEditingId && paymentDraft && <Modal className="bp-bill-modal" title={hi ? "चरण 7 · Supplier Payment & Ledger" : "Step 7 · Supplier Payment & Ledger"} description={`${paymentDraft.id} · ${paymentDraft.supplier}`} labelledBy="bp-payment-title" describedBy="bp-payment-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={() => setPaymentEditingId(null)} footer={<><button type="button" className="secondary-btn" onClick={() => setPaymentEditingId(null)}>{hi ? "बंद करें" : "Close"}</button><button type="button" className="primary-btn" disabled={activeOutstanding <= 0} onClick={savePayment}><Save size={15}/>{hi ? "भुगतान दर्ज करें" : "Record Payment"}</button></>}>
      <div className="bp-bill-summary"><span>{hi ? "Supplier Payable" : "Supplier Payable"}<strong>₹{(paymentReconciliation?.supplierPayable ?? 0).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span><span>{hi ? "Transporter Payable" : "Transporter Payable"}<strong>₹{(paymentReconciliation?.transporterPayable ?? 0).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span><span>{hi ? "कुल देय" : "Total Payable"}<strong>₹{(paymentReconciliation?.totalPayable ?? 0).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span><span>{hi ? "Supplier Paid" : "Supplier Paid"}<strong>₹{paymentPaid.toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span><span>{hi ? "Transporter Paid" : "Transporter Paid"}<strong>₹{transporterPaid.toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span><span className="bp-bill-grand-total">{hi ? "कुल बकाया" : "Total Outstanding"}<strong>₹{(supplierPaymentOutstanding + transporterPaymentOutstanding).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</strong></span></div>
      <div className="bp-bill-form-grid">
        <label className="full-width">{hi ? "भुगतान किसे?" : "Pay To"}<select value={paymentCreditor} onChange={e => { setPaymentCreditor(e.target.value as "supplier" | "transporter"); setPaymentForm(emptyPaymentForm()); setPaymentNotice(""); }}><option value="supplier">Supplier · {paymentDraft.supplier}</option>{(paymentReconciliation?.transporterPayable || 0) > 0 && <option value="transporter">Transporter · Separate Freight Bill</option>}</select></label>
        <div className="full-width bp-inline-notice">{paymentCreditor === "supplier" ? (hi ? "Supplier" : "Supplier") : (hi ? "Transporter" : "Transporter")} · {hi ? "कुल देय" : "Payable"}: ₹{(paymentCreditor === "supplier" ? paymentReconciliation?.supplierPayable ?? 0 : paymentReconciliation?.transporterPayable ?? 0).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})} · {hi ? "भुगतान" : "Paid"}: ₹{activePaid.toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})} · {hi ? "बकाया" : "Outstanding"}: ₹{activeOutstanding.toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2})}</div>
        <label>{hi ? "भुगतान तारीख" : "Payment Date"} <span className="bp-required" aria-hidden="true">*</span><input type="date" value={paymentForm.date} onChange={e => setPaymentForm(old => ({...old,date:e.target.value}))}/></label>
        <label>{hi ? "भुगतान राशि (₹)" : "Payment Amount (₹)"} <span className="bp-required" aria-hidden="true">*</span><input type="number" min="0.01" max={activeOutstanding} step="0.01" value={paymentForm.amount} onChange={e => setPaymentForm(old => ({...old,amount:e.target.value}))}/></label>
        <label>{hi ? "भुगतान माध्यम" : "Payment Mode"}<select value={paymentForm.mode} onChange={e => setPaymentForm(old => ({...old,mode:e.target.value as SupplierPaymentForm["mode"]}))}><option>Bank Transfer</option><option>UPI</option><option>Cash</option><option>Cheque</option><option>Other</option></select></label>
        <label>{hi ? "UTR / Cheque / Transaction Ref." : "UTR / Cheque / Transaction Ref."}<input value={paymentForm.reference} onChange={e => setPaymentForm(old => ({...old,reference:e.target.value}))} maxLength={100}/></label>
        <label className="full-width">{hi ? "नोट्स" : "Notes"}<textarea rows={2} value={paymentForm.notes} maxLength={500} onChange={e => setPaymentForm(old => ({...old,notes:e.target.value}))}/></label>
      </div>
      {paymentNotice && <p className="bp-inline-notice" role="alert">{paymentNotice}</p>}
      <h3>{paymentCreditor === "supplier" ? (hi ? "Supplier भुगतान इतिहास" : "Supplier Payment History") : (hi ? "Transporter भुगतान इतिहास" : "Transporter Payment History")}</h3>
      <div className="bp-block-table-wrap" role="region" tabIndex={0} aria-label={hi ? "ब्लॉक विवरण की स्क्रॉल होने वाली तालिका" : "Scrollable block details table"}><table className="module-table"><thead><tr><th>{hi ? "तारीख" : "Date"}</th><th>{hi ? "राशि" : "Amount"}</th><th>{hi ? "माध्यम" : "Mode"}</th><th>{hi ? "रेफरेंस" : "Reference"}</th><th>{hi ? "कार्रवाई" : "Action"}</th></tr></thead><tbody>{activePayments.map(payment => <tr key={payment.id}><td>{payment.date}</td><td>₹{Number(payment.amount).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})}</td><td>{payment.mode}</td><td>{payment.reference || "—"}</td><td><button type="button" className="text-link" disabled={!canDo(role, "purchase", "add")} onClick={() => startEditPayment(payment)}><Pencil size={13}/>{hi ? "संपादित करें" : "Edit"}</button><button type="button" className="text-link danger-link" disabled={!canDo(role, "purchase", "add")} onClick={() => removePayment(paymentDraft, paymentCreditor, payment.id)}><Trash2 size={13}/>{hi ? "हटाएँ" : "Remove"}</button></td></tr>)}{!activePayments.length && <tr><td colSpan={5}>{hi ? "अभी कोई भुगतान दर्ज नहीं है।" : "No payments recorded yet."}</td></tr>}</tbody></table></div>
      <p className="bp-measurement-footnote">{hi ? "Supplier और Transporter के भुगतान अलग-अलग browser-local histories में रखे जाते हैं। यह वास्तविक bank verification या accounting ledger posting नहीं है।" : "Supplier and transporter payments are stored in separate browser-local histories. This is not bank verification or a production accounting-ledger posting."}</p>
    </Modal>}
    {billEditingId && billDraft && <Modal className="bp-bill-modal" title={hi ? "चरण 6 · Supplier Bill & Expenses" : "Step 6 · Supplier Bill & Additional Expenses"} description={`${billDraft.id} · ${billDraft.supplier} · ${hi ? "Inward purchase के लिए बिल दर्ज करें" : "Record the supplier invoice for this inwarded purchase"}`} labelledBy="bp-bill-title" describedBy="bp-bill-description" closeLabel={hi ? "बंद करें" : "Close"} onClose={() => setBillEditingId(null)} footer={<><button type="button" className="secondary-btn" onClick={() => setBillEditingId(null)}>{hi ? "रद्द करें" : "Cancel"}</button><button type="button" className="primary-btn" onClick={saveBill}><Save size={15}/>{hi ? "Supplier Bill सेव करें" : "Save Supplier Bill"}</button></>}>
      <div className="bp-bill-form-grid">
        <label>{hi ? "Supplier Invoice / Bill No." : "Supplier Invoice / Bill No."} <span className="bp-required" aria-hidden="true">*</span><input value={billForm.invoiceNo} onChange={e => setBillForm(old => ({ ...old, invoiceNo: e.target.value }))} maxLength={80} placeholder="INV-001"/></label>
        <label>{hi ? "Bill Date" : "Bill Date"} <span className="bp-required" aria-hidden="true">*</span><input type="date" value={billForm.billDate} onChange={e => setBillForm(old => ({ ...old, billDate: e.target.value }))}/></label>
        <label>{hi ? "Block Purchase Amount (₹)" : "Block Purchase Amount (₹)"}<input type="number" value={billValuation.toFixed(2)} readOnly aria-readonly="true"/></label>
        <label>GST Rate (%)<input type="number" min="0" max="100" step="0.01" value={billForm.gstRate} onChange={e => setBillForm(old => ({ ...old, gstRate: e.target.value }))}/></label>
        <label>{hi ? "Freight Billing" : "Freight Billing"}<select value={billForm.freightMode || "purchase_bill"} onChange={e => setBillForm(old => ({ ...old, freightMode: e.target.value as "purchase_bill" | "transporter_bill" }))}><option value="purchase_bill">Included in Purchase Bill</option><option value="transporter_bill">Separate Transporter Bill (separate payable)</option></select></label>
        {billForm.freightMode === "transporter_bill" && <><label>{hi ? "Transporter Bill No." : "Transporter Bill No."} <span className="bp-required" aria-hidden="true">*</span><input value={billForm.transporterBillNo || ""} onChange={e => setBillForm(old => ({ ...old, transporterBillNo: e.target.value }))} maxLength={80}/></label><label>{hi ? "Transporter / फर्म का नाम" : "Transporter / Firm Name"}<input value={billForm.transporterName || ""} onChange={e => setBillForm(old => ({ ...old, transporterName: e.target.value }))} maxLength={120} placeholder="Transporter name"/></label></>}
        <label>{hi ? "Transport Rate (₹ / TON / KM)" : "Transport Rate (₹ / TON / KM)"}<input type="number" min="0" step="0.01" value={billForm.freightRate || "0"} onChange={e => setBillForm(old => ({ ...old, freightRate: e.target.value }))}/></label>
        <label>{hi ? "Transport Distance (KM)" : "Transport Distance (KM)"}<input type="number" min="0" step="0.1" value={billForm.transportKm || "0"} onChange={e => setBillForm(old => ({ ...old, transportKm: e.target.value }))}/></label>
        <label>{hi ? "Loading (₹)" : "Loading (₹)"}<input type="number" min="0" step="0.01" value={billForm.loadingExpense} onChange={e => setBillForm(old => ({ ...old, loadingExpense: e.target.value }))}/></label>
        <label>{hi ? "Royalty Rate (₹ / TON)" : "Royalty Rate (₹ / TON)"}<input type="number" min="0" step="0.01" value={billForm.royaltyRate || "0"} onChange={e => setBillForm(old => ({ ...old, royaltyRate: e.target.value }))}/></label>
        <label>{hi ? "अन्य खर्च (₹)" : "Other Expenses (₹)"}<input type="number" min="0" step="0.01" value={billForm.otherExpense} onChange={e => setBillForm(old => ({ ...old, otherExpense: e.target.value }))}/></label>
        <label className="full-width">{hi ? "नोट्स / बिल संदर्भ" : "Notes / Bill Reference"}<textarea rows={2} maxLength={500} value={billForm.notes} onChange={e => setBillForm(old => ({ ...old, notes: e.target.value }))}/></label>
      </div>
      <div className="bp-bill-summary"><span>{hi ? "Block valuation" : "Block valuation"}<strong>₹{billValuation.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Taxable bill" : "Taxable bill"}<strong>₹{billBase.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "GST amount" : "GST amount"}<strong>₹{billGst.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Invoice total" : "Invoice total"}<strong>₹{billInvoiceTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Supplier Payable" : "Supplier Payable"}<strong>₹{(billInvoiceTotal + computedRoyalty + (Number(billForm.loadingExpense) || 0) + (Number(billForm.otherExpense) || 0) + (billForm.freightMode === "purchase_bill" ? computedFreight : 0)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Transporter Payable" : "Transporter Payable"}<strong>₹{(billForm.freightMode === "transporter_bill" ? computedFreight : 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Royalty Amount" : "Royalty Amount"}<strong>₹{computedRoyalty.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Transport Amount" : "Transport Amount"}<strong>₹{computedFreight.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "कुल अतिरिक्त खर्च" : "Total additional expenses"}<strong>₹{billExpenses.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>{hi ? "Landed Cost (GST से पहले)" : "Landed cost (before GST)"}<strong>₹{billCostBeforeGst.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span className="bp-bill-grand-total">{hi ? "Invoice Payable Total (GST सहित)" : "Invoice payable total (including GST)"}<strong>₹{billLandedTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span></div>
      {billDraft && (() => { const breakdown = calculateBlockChargeBreakdown(billDraft.blocks.map(block => ({ id: block.id, weightTon: Number(block.weightTon), negotiatedRate: Number(billDraft.rate) })), Number(billForm.gstRate) || 0, Number(billForm.royaltyRate) || 0, Number(billForm.freightRate) || 0, Number(billForm.transportKm) || 0, (Number(billForm.loadingExpense) || 0) + (Number(billForm.otherExpense) || 0)); return <section className="bp-trip-allocation"><h3>{hi ? "ब्लॉक-वार वास्तविक Landed Cost" : "Block-wise Landed Cost Breakup"}</h3><p>{hi ? `गाड़ी ${billDraft.vehicleNo || "नंबर दर्ज नहीं"} · साझा खर्च इसी खरीद/ट्रिप के ब्लॉकों में TON के अनुपात से` : `Vehicle ${billDraft.vehicleNo || "not recorded"} · shared expenses are allocated by TON within this purchase trip`}</p>{breakdown.valid ? <><div className="bp-block-table-wrap"><table className="module-table"><thead><tr><th>Block ID</th><th>Weight TON</th><th>Purchase Value</th><th>GST (separate)</th><th>Royalty</th><th>Transport</th><th>Other Share</th><th>Landed Cost</th><th>Landed ₹ / TON</th></tr></thead><tbody>{breakdown.rows.map(item => { const block = billDraft.blocks.find(row => row.id === item.id)!; return <tr key={item.id}><td>{block.permanentBlockId || block.id}</td><td>{item.weightTon.toFixed(3)}</td><td>{money(item.purchaseValue)}</td><td>{money(item.gst)}</td><td>{money(item.royalty)}</td><td>{money(item.transport)}</td><td>{money(item.otherExpense)}</td><td><strong>{money(item.landedCost)}</strong></td><td>{money(item.landedCostPerTon)}</td></tr>; })}</tbody><tfoot><tr><th colSpan={2}>Total</th><th>{money(breakdown.totals.purchaseValue)}</th><th>{money(breakdown.totals.gst)}</th><th>{money(breakdown.totals.royalty)}</th><th>{money(breakdown.totals.transport)}</th><th>{money(breakdown.totals.otherExpense)}</th><th>{money(breakdown.totals.landedCost)}</th><th>—</th></tr></tfoot></table></div><p className="bp-inline-notice">GST is shown separately and excluded from inventory landed cost. Transport is included in block landed cost even when its bill is recorded separately.</p></> : <p className="bp-inline-notice">{hi ? "प्रत्येक ब्लॉक का वैध TON वजन दर्ज करने के बाद लागत का बँटवारा होगा।" : "Enter a valid TON weight for every block to calculate the breakup."}</p>}</section>; })()}
      
      {billNotice && <p className="bp-inline-notice" role="alert">{billNotice}</p>}
      <p className="bp-measurement-footnote">{hi ? "GST केवल (कुल Block TON × Negotiated Rate) पर calculate होगा। Royalty = कुल TON × Royalty Rate और Transport = कुल TON × Transport Rate × KM। यदि freight/loading/royalty पहले से supplier invoice या negotiated rate में शामिल हैं तो उन्हें दोबारा दर्ज न करें। यह ledger posting नहीं है।" : "GST is calculated on (total block TON × negotiated purchase rate) only. Royalty = total TON × royalty rate; transport = total TON × transport rate × KM. Freight is counted once: in the supplier bill or as a separate transporter bill. Do not duplicate freight/loading/royalty already included in the negotiated rate or invoice. No ledger posting occurs."}</p>
    </Modal>}
  </div>;
}
