import { isFutureDate } from "./validation";

export function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function hasDuplicateIds(values: string[]): boolean {
  const normalized = values.map(value => value.trim().toLocaleLowerCase());
  return normalized.some((value, index) => !value || normalized.indexOf(value) !== index);
}

export function hasDuplicateInvoice(
  rows: Array<{ id: string; supplier: string; invoiceNo?: string }>,
  currentId: string,
  supplier: string,
  invoiceNo: string,
): boolean {
  const supplierKey = supplier.trim().toLocaleLowerCase();
  const invoiceKey = invoiceNo.trim().toLocaleLowerCase();
  return rows.some(row => row.id !== currentId
    && row.supplier.trim().toLocaleLowerCase() === supplierKey
    && (row.invoiceNo || "").trim().toLocaleLowerCase() === invoiceKey);
}

export function hasDuplicatePermanentBlockIds(values: string[]): boolean {
  return hasDuplicateIds(values.filter(Boolean));
}

/** Prevent a revised supplier bill from making already-recorded payments exceed the payable total. */
export function isBillTotalSufficientForPayments(landedTotal: number, paidTotal: number, roundingTolerance = 0.005): boolean {
  return Number.isFinite(landedTotal) && Number.isFinite(paidTotal)
    && landedTotal >= 0 && paidTotal >= 0 && landedTotal + roundingTolerance >= paidTotal;
}

export function hasDuplicateTransporterBill(
  rows: { id: string; transporterName?: string; transporterBillNo?: string }[],
  currentId: string,
  transporterName: string,
  billNo: string,
): boolean {
  const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
  const transporter = normalize(transporterName);
  const number = normalize(billNo);
  if (!transporter || !number) return false;
  return rows.some(row => row.id !== currentId && normalize(row.transporterName || "") === transporter && normalize(row.transporterBillNo || "") === number);
}
/** Validates every persisted numeric/statutory field used by Block Purchase costing and voucher posting. */
export function isValidStoredSupplierBill(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const text = (v: unknown) => typeof v === "string";
  const optionalText = (v: unknown) => v === undefined || typeof v === "string";
  const numeric = (v: unknown, min = 0, max = 100000000, allowBlank = false) => {
    if (v === undefined) return true;
    if (typeof v !== "string" && typeof v !== "number") return false;
    if (typeof v === "string" && v.trim() === "") return allowBlank;
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max;
  };
  const invoiceNo = typeof row.invoiceNo === "string" ? row.invoiceNo.trim() : "";
  const billDate = typeof row.billDate === "string" ? row.billDate : "";
  const taxable = Number(row.taxableAmount);
  if (!invoiceNo || !isValidDateOnly(billDate) || isFutureDate(billDate)
    || !numeric(row.taxableAmount, 0.01) || !Number.isFinite(taxable)) return false;
  if (![row.gstRate].every(v => numeric(v, 0, 100))) return false;
  if (![row.freight, row.loadingExpense, row.royalty, row.otherExpense].every(v => numeric(v))) return false;
  if (![row.discount, row.gstAmount, row.ownTruckFreight].every(v => numeric(v))) return false;
  if (row.discount !== undefined && Number(row.discount) > taxable) return false;
  if (![row.freightRate, row.transportKm, row.royaltyRate].every(v => numeric(v, 0, 100000000, true))) return false;
  if (!numeric(row.tdsRate, 0, 100, true)) return false;
  if (row.roundOff !== undefined && !numeric(row.roundOff, -100000000, 100000000, true)) return false;
  if (row.gstMode !== undefined && row.gstMode !== "rate" && row.gstMode !== "manual") return false;
  if (row.gstTreatment !== undefined && !["taxable", "exempt", "zero_rated", "composition"].includes(String(row.gstTreatment))) return false;
  if (row.freightMode !== undefined && row.freightMode !== "purchase_bill" && row.freightMode !== "transporter_bill") return false;
  if (row.gstInclusive !== undefined && typeof row.gstInclusive !== "boolean") return false;
  if (row.itcEligible !== undefined && typeof row.itcEligible !== "boolean") return false;
  if (row.gstMode === "manual" && row.gstAmount === undefined) return false;
  if (row.gstInclusive === true && row.gstMode === "manual" && Number(row.gstAmount) > Math.max(0, taxable - Number(row.discount ?? 0)) + 0.005) return false;
  return ["invoiceNo", "billDate", "taxableAmount", "gstRate", "freight", "loadingExpense", "royalty", "otherExpense", "notes"].every(key => text(row[key]))
    && optionalText(row.transporterBillNo) && optionalText(row.transporterName) && optionalText(row.accountingVoucherId)
    && optionalText(row.transporterVoucherId) && optionalText(row.tdsVoucherId) && optionalText(row.tdsSection)
    && optionalText(row.voucherSignature) && optionalText(row.ewayBillNo) && optionalText(row.ownTruckFreightVoucherId) && optionalText(row.savedAt);
}
/** Validates persisted trip weights and shared expenses before landed-cost allocation. */
export function isValidStoredPurchaseTrip(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const optionalText = (v: unknown) => v === undefined || typeof v === "string";
  const optionalAmount = (v: unknown) => v === undefined || (typeof v === "string" || typeof v === "number")
    && (typeof v !== "string" || v.trim() === "" || (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100000000))
    && (typeof v !== "number" || (Number.isFinite(v) && v >= 0 && v <= 100000000));
  return typeof row.id === "string" && row.id.trim() !== ""
    && typeof row.date === "string" && isValidDateOnly(row.date) && !isFutureDate(row.date)
    && typeof row.vehicleNo === "string" && Array.isArray(row.blockIds)
    && row.blockIds.every(id => typeof id === "string" && id.trim() !== "")
    && new Set(row.blockIds.map(id => id.trim().toLocaleLowerCase())).size === row.blockIds.length
    && ["grossWeightTon", "tareWeightTon", "freight", "royalty", "loadingExpense", "otherExpense"].every(key => optionalAmount(row[key]))
    && optionalText(row.notes);
}

/** Validates persisted supplier debit/credit notes before journal voucher generation. */
export function isValidStoredSupplierAdjustmentNote(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const amount = Number(row.amount);
  const optionalText = (v: unknown) => v === undefined || typeof v === "string";
  return typeof row.id === "string" && row.id.trim() !== ""
    && (row.kind === "DEBIT" || row.kind === "CREDIT")
    && typeof row.number === "string" && row.number.trim() !== ""
    && typeof row.date === "string" && isValidDateOnly(row.date) && !isFutureDate(row.date)
    && Number.isFinite(amount) && amount > 0 && amount <= 100000000
    && typeof row.reason === "string" && row.reason.trim() !== ""
    && optionalText(row.billId) && optionalText(row.notes) && optionalText(row.createdAt)
    && optionalText(row.accountingVoucherId);
}


/** Collect bank/UPI/cheque references across every purchase and transporter payment. */
export function collectPurchasePaymentReferences(drafts: unknown[], excludePaymentId = ""): string[] {
  const references: string[] = [];
  for (const draft of drafts) {
    if (!draft || typeof draft !== "object" || Array.isArray(draft)) continue;
    const row = draft as Record<string, unknown>;
    for (const key of ["payments", "transporterPayments"]) {
      if (!Array.isArray(row[key])) continue;
      for (const item of row[key] as unknown[]) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const payment = item as Record<string, unknown>;
        if (typeof payment.reference === "string" && payment.reference.trim()
          && (typeof payment.id !== "string" || payment.id !== excludePaymentId)) {
          references.push(payment.reference);
        }
      }
    }
  }
  return references;
}
