export type SupplierBillAmounts = {
  taxableAmount: number;
  gstRate: number;
  freight?: number;
  loadingExpense?: number;
  royalty?: number;
  otherExpense?: number;
};

export function blockPurchaseValue(weightTon: number, negotiatedRate: number): number {
  if (!Number.isFinite(weightTon) || !Number.isFinite(negotiatedRate) || weightTon < 0 || negotiatedRate < 0) return 0;
  return weightTon * negotiatedRate;
}

export function truckWeighment(grossTon: number, tareTon: number, allocatedTon: number, toleranceTon = 0.01) {
  const netTon = grossTon - tareTon;
  const validInputs = [grossTon, tareTon, allocatedTon, toleranceTon].every(Number.isFinite)
    && grossTon > 0 && tareTon >= 0 && allocatedTon >= 0 && toleranceTon >= 0;
  return {
    netTon,
    differenceTon: Math.abs(allocatedTon - netTon),
    valid: validInputs && netTon > 0 && Math.abs(allocatedTon - netTon) <= toleranceTon,
  };
}

export function supplierBillAmounts(bill: SupplierBillAmounts) {
  const taxable = Number.isFinite(bill.taxableAmount) && bill.taxableAmount >= 0 ? bill.taxableAmount : 0;
  const gstRate = Number.isFinite(bill.gstRate) && bill.gstRate >= 0 ? bill.gstRate : 0;
  const expenses = [bill.freight, bill.loadingExpense, bill.royalty, bill.otherExpense]
    .reduce<number>((sum, amount) => sum + (typeof amount === "number" && Number.isFinite(amount) && amount > 0 ? amount : 0), 0);
  const gst = taxable * gstRate / 100;
  const invoiceTotal = taxable + gst;
  return { taxable, gst, invoiceTotal, expenses, landedTotal: taxable + expenses };
}

export function supplierOutstanding(invoiceTotal: number, expenses: number, paid: number): number {
  if (![invoiceTotal, expenses, paid].every(Number.isFinite)) return 0;
  return Math.max(0, invoiceTotal + expenses - paid);
}

export function isPaymentWithinOutstanding(amount: number, outstanding: number, roundingTolerance = 0.005): boolean {
  return Number.isFinite(amount) && Number.isFinite(outstanding) && amount > 0 && outstanding >= 0 && amount <= outstanding + roundingTolerance;
}

export type TripCostBlock = { id: string; weightTon: number; purchaseValue: number };
/** Allocates shared vehicle-trip expenses by block TON; the final block absorbs paise rounding. */
export function allocateTripLandedCost(blocks: TripCostBlock[], sharedExpense: number) {
  const valid = Number.isFinite(sharedExpense) && sharedExpense >= 0 && blocks.length > 0
    && blocks.every(block => Number.isFinite(block.weightTon) && block.weightTon > 0 && Number.isFinite(block.purchaseValue) && block.purchaseValue >= 0);
  const totalTon = blocks.reduce((sum, block) => sum + block.weightTon, 0);
  if (!valid || totalTon <= 0) return { valid: false, totalTon, sharedExpense: 0, rows: [] as Array<{ id: string; allocatedExpense: number; landedCost: number; landedCostPerTon: number }> };
  let allocated = 0;
  const rows = blocks.map((block, index) => {
    const share = index === blocks.length - 1 ? Number((sharedExpense - allocated).toFixed(2)) : Number((sharedExpense * block.weightTon / totalTon).toFixed(2));
    allocated += share;
    const landedCost = Number((block.purchaseValue + share).toFixed(2));
    return { id: block.id, allocatedExpense: share, landedCost, landedCostPerTon: Number((landedCost / block.weightTon).toFixed(2)) };
  });
  return { valid: true, totalTon, sharedExpense: Number(sharedExpense.toFixed(2)), rows };
}


/** Converts an entered GST amount into an effective percentage for block-wise display allocation. */
export function effectiveGstRateFromAmount(taxableAmount: number, gstAmount: number): number {
  if (!Number.isFinite(taxableAmount) || !Number.isFinite(gstAmount) || taxableAmount <= 0 || gstAmount < 0) return 0;
  return Number((gstAmount / taxableAmount * 100).toFixed(6));
}

/** GST is calculated only on the block purchase value (TON × negotiated rate). */
export function purchaseGst(totalTon: number, negotiatedRate: number, gstRate: number): number {
  const base = blockPurchaseValue(totalTon, negotiatedRate);
  if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) return 0;
  return Number((base * gstRate / 100).toFixed(2));
}

/** Flat freight/royalty amounts are shared costs; rate-based amounts are already calculated per TON. */
export function flatBlockPurchaseSharedExpenses(input: {
  freightAmount: number;
  freightRate: number;
  royaltyAmount: number;
  royaltyRate: number;
  loadingExpense: number;
  otherExpense: number;
  ownTruckFreight: number;
}): number {
  const safe = (value: number) => Number.isFinite(value) && value > 0 ? value : 0;
  const flatFreight = safe(input.freightRate) > 0 ? 0 : safe(input.freightAmount);
  const flatRoyalty = safe(input.royaltyRate) > 0 ? 0 : safe(input.royaltyAmount);
  return Number((flatFreight + flatRoyalty + safe(input.loadingExpense) + safe(input.otherExpense) + safe(input.ownTruckFreight)).toFixed(2));
}

/** Royalty is calculated per TON, then multiplied by total block weight. */
export function royaltyAmount(totalTon: number, royaltyRatePerTon: number): number {
  if (![totalTon, royaltyRatePerTon].every(Number.isFinite) || totalTon < 0 || royaltyRatePerTon < 0) return 0;
  return Number((totalTon * royaltyRatePerTon).toFixed(2));
}

/** Transport = total TON × rate per TON per KM × distance in KM. */
export function transportAmount(totalTon: number, transportRatePerTonKm: number, distanceKm: number): number {
  if (![totalTon, transportRatePerTonKm, distanceKm].every(Number.isFinite) || totalTon < 0 || transportRatePerTonKm < 0 || distanceKm < 0) return 0;
  const distanceMultiplier = distanceKm > 0 ? distanceKm : 1;
  return Number((totalTon * transportRatePerTonKm * distanceMultiplier).toFixed(2));
}


export type BlockChargeInput = { id: string; weightTon: number; negotiatedRate: number };
export type BlockChargeRow = {
  id: string; weightTon: number; purchaseValue: number; gst: number; royalty: number;
  transport: number; otherExpense: number; landedCost: number; landedCostPerTon: number;
};

/** Calculates block-level landed cost. GST is reported separately and excluded from landed cost. */
export function calculateBlockChargeBreakdown(
  blocks: BlockChargeInput[],
  gstRate: number,
  royaltyRatePerTon: number,
  transportRatePerTonKm: number,
  distanceKm: number,
  otherSharedExpense = 0,
) {
  const valid = blocks.length > 0
    && blocks.every(block => block.id.trim().length > 0 && Number.isFinite(block.weightTon) && block.weightTon > 0 && Number.isFinite(block.negotiatedRate) && block.negotiatedRate >= 0)
    && Number.isFinite(gstRate) && gstRate >= 0 && gstRate <= 100
    && Number.isFinite(royaltyRatePerTon) && royaltyRatePerTon >= 0
    && Number.isFinite(transportRatePerTonKm) && transportRatePerTonKm >= 0
    && Number.isFinite(distanceKm) && distanceKm >= 0
    && Number.isFinite(otherSharedExpense) && otherSharedExpense >= 0;
  const totalTon = blocks.reduce((sum, block) => sum + (Number.isFinite(block.weightTon) ? block.weightTon : 0), 0);
  if (!valid || totalTon <= 0) return { valid: false, totalTon, totals: { purchaseValue: 0, gst: 0, royalty: 0, transport: 0, otherExpense: 0, landedCost: 0 }, rows: [] as BlockChargeRow[] };

  let otherAllocated = 0;
  const rows = blocks.map((block, index): BlockChargeRow => {
    const purchaseValue = Number((block.weightTon * block.negotiatedRate).toFixed(2));
    const gst = Number((purchaseValue * gstRate / 100).toFixed(2));
    const royalty = Number((block.weightTon * royaltyRatePerTon).toFixed(2));
    const distanceMultiplier = distanceKm > 0 ? distanceKm : 1;
    const transport = Number((block.weightTon * transportRatePerTonKm * distanceMultiplier).toFixed(2));
    const otherExpense = index === blocks.length - 1
      ? Number((otherSharedExpense - otherAllocated).toFixed(2))
      : Number((otherSharedExpense * block.weightTon / totalTon).toFixed(2));
    otherAllocated += otherExpense;
    const landedCost = Number((purchaseValue + royalty + transport + otherExpense).toFixed(2));
    return { id: block.id, weightTon: block.weightTon, purchaseValue, gst, royalty, transport, otherExpense, landedCost, landedCostPerTon: Number((landedCost / block.weightTon).toFixed(2)) };
  });
  const sum = (key: keyof Pick<BlockChargeRow, 'purchaseValue' | 'gst' | 'royalty' | 'transport' | 'otherExpense' | 'landedCost'>) => Number(rows.reduce((total, row) => total + row[key], 0).toFixed(2));
  return { valid: true, totalTon, totals: { purchaseValue: sum('purchaseValue'), gst: sum('gst'), royalty: sum('royalty'), transport: sum('transport'), otherExpense: sum('otherExpense'), landedCost: sum('landedCost') }, rows };
}

export type PurchaseBillReconciliationInput = {
  supplierInvoiceTotal: number;
  supplierExpenses: number;
  freightAmount: number;
  freightMode: "purchase_bill" | "transporter_bill";
  paidAmount: number;
};

/** Splits the payable by creditor while counting freight exactly once. */
export function reconcilePurchaseBills(input: PurchaseBillReconciliationInput) {
  const values = [input.supplierInvoiceTotal, input.supplierExpenses, input.freightAmount, input.paidAmount];
  const valid = values.every(value => Number.isFinite(value) && value >= 0)
    && (input.freightMode === "purchase_bill" || input.freightMode === "transporter_bill");
  if (!valid) return { valid: false, supplierPayable: 0, transporterPayable: 0, totalPayable: 0, paidAmount: 0, outstanding: 0, freightCount: 0 };
  const supplierFreight = input.freightMode === "purchase_bill" ? input.freightAmount : 0;
  const transporterFreight = input.freightMode === "transporter_bill" ? input.freightAmount : 0;
  const supplierPayable = Number((input.supplierInvoiceTotal + input.supplierExpenses + supplierFreight).toFixed(2));
  const transporterPayable = Number(transporterFreight.toFixed(2));
  const totalPayable = Number((supplierPayable + transporterPayable).toFixed(2));
  return { valid: true, supplierPayable, transporterPayable, totalPayable, paidAmount: Number(input.paidAmount.toFixed(2)), outstanding: Number(Math.max(0, totalPayable - input.paidAmount).toFixed(2)), freightCount: input.freightAmount > 0 ? 1 : 0 };
}


/** Outstanding for one creditor only; never nets supplier and transporter payments against each other. */
export function creditorOutstanding(payable: number, paid: number): number {
  if (![payable, paid].every(Number.isFinite) || payable < 0 || paid < 0) return 0;
  return Number(Math.max(0, payable - paid).toFixed(2));
}

/** Checks transaction references across both creditor histories for one purchase. */
export function hasDuplicatePaymentReference(reference: string, existingReferences: string[]): boolean {
  const normalized = reference.trim().toLocaleLowerCase();
  if (!normalized) return false;
  return existingReferences.some(item => item.trim().toLocaleLowerCase() === normalized);
}

/** Next accounting voucher row for one posting; null when invalid or an identical party+description+amount voucher already exists. */
export function accountingVoucherRow(rows: string[][], prefix: string, party: string, description: string, amount: number, mode: string, date: string): string[] | null {
  const name = party.trim();
  if (!name || !Number.isFinite(amount) || amount <= 0) return null;
  const rounded = Math.round(amount * 100) / 100;
  if (rows.some(r => r[1] === name && r[2] === description && Math.round((parseFloat((r[3] ?? "").replace(/[^0-9.-]/g, "")) || 0) * 100) / 100 === rounded)) return null;
  const max = rows.reduce((m, r) => { const id = String(r[0] ?? ""); if (!id.startsWith(prefix + "-")) return m; const n = parseInt(id.slice(prefix.length + 1), 10); return Number.isNaN(n) ? m : Math.max(m, n); }, 0);
  return [prefix + "-" + String(max + 1).padStart(4, "0"), name, description, "₹" + rounded.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), mode, date || "—", "Posted"];
}

export type PurchaseLandedCostBlock = { id: string; weightTon: number };
export type PurchaseLandedCostBill = {
  taxableAfterDiscount: number;
  /** Signed invoice rounding adjustment; included in inventory landed cost, not GST base. */
  roundOff?: number;
  freight?: number;
  loadingExpense?: number;
  royalty?: number;
  otherExpense?: number;
  ownTruckFreight?: number;
};

/** Allocates all supplier-bill purchase value and non-GST costs across the purchase blocks by TON. */
export function allocatePurchaseLandedCosts(blocks: PurchaseLandedCostBlock[], bills: PurchaseLandedCostBill[], tripExpenseByBlock: Record<string, number> = {}) {
  const blockIds = new Set(blocks.map(block => block.id.trim()));
  const validBlocks = blocks.length > 0 && blockIds.size === blocks.length
    && blocks.every(block => block.id.trim() && block.id === block.id.trim() && Number.isFinite(block.weightTon) && block.weightTon > 0);
  const validTripExpenses = Object.entries(tripExpenseByBlock).every(([id, value]) =>
    id === id.trim() && blockIds.has(id) && Number.isFinite(value) && value >= 0);
  const validBills = bills.length > 0 && bills.every(bill => {
    const roundOff = bill.roundOff ?? 0;
    return Number.isFinite(bill.taxableAfterDiscount) && bill.taxableAfterDiscount >= 0
      && Number.isFinite(roundOff) && bill.taxableAfterDiscount + roundOff >= 0
      && [bill.freight ?? 0, bill.loadingExpense ?? 0, bill.royalty ?? 0, bill.otherExpense ?? 0, bill.ownTruckFreight ?? 0]
        .every(value => Number.isFinite(value) && value >= 0);
  });
  const totalTon = blocks.reduce((sum, block) => sum + (Number.isFinite(block.weightTon) ? block.weightTon : 0), 0);
  if (!validBlocks || !validBills || !validTripExpenses || totalTon <= 0) {
    return { valid: false, totalTon, purchaseValue: 0, sharedExpenses: 0, landedTotal: 0, rows: [] as Array<{ id: string; allocatedPurchaseValue: number; allocatedExpenses: number; landedCost: number }> };
  }
  // Round-off changes inventory value but never changes the GST taxable base.
  const purchaseValue = Number(bills.reduce((sum, bill) => sum + bill.taxableAfterDiscount + (bill.roundOff ?? 0), 0).toFixed(2));
  const sharedExpenses = Number(bills.reduce((sum, bill) => sum + (bill.freight ?? 0) + (bill.loadingExpense ?? 0) + (bill.royalty ?? 0) + (bill.otherExpense ?? 0) + (bill.ownTruckFreight ?? 0), 0).toFixed(2));
  const tripExpenses = Number(Object.values(tripExpenseByBlock).reduce((sum, value) => sum + value, 0).toFixed(2));
  const landedTotal = Number((purchaseValue + sharedExpenses + tripExpenses).toFixed(2));
  let allocatedPurchase = 0;
  let allocatedExpenses = 0;
  const rows = blocks.map((block, index) => {
    const last = index === blocks.length - 1;
    const allocatedPurchaseValue = last ? Number((purchaseValue - allocatedPurchase).toFixed(2)) : Number((purchaseValue * block.weightTon / totalTon).toFixed(2));
    const allocatedExpense = last ? Number((sharedExpenses - allocatedExpenses).toFixed(2)) : Number((sharedExpenses * block.weightTon / totalTon).toFixed(2));
    allocatedPurchase += allocatedPurchaseValue;
    allocatedExpenses += allocatedExpense;
    const tripExpense = Number((tripExpenseByBlock[block.id] || 0).toFixed(2));
    return { id: block.id, allocatedPurchaseValue, allocatedExpenses: Number((allocatedExpense + tripExpense).toFixed(2)), landedCost: Number((allocatedPurchaseValue + allocatedExpense + tripExpense).toFixed(2)) };
  });
  return { valid: true, totalTon, purchaseValue, sharedExpenses, tripExpenses, landedTotal, rows };
}
