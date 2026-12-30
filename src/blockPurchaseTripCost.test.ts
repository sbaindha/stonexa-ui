import { describe, expect, it } from "vitest";
import { allocateTripLandedCost, calculateBlockChargeBreakdown, creditorOutstanding, hasDuplicatePaymentReference } from "./blockPurchaseCalculations";

describe("allocateTripLandedCost", () => {
  it("allocates one vehicle's shared expenses across its blocks by TON", () => {
    const result = allocateTripLandedCost([
      { id: "A", weightTon: 10, purchaseValue: 100000 },
      { id: "B", weightTon: 20, purchaseValue: 200000 },
      { id: "C", weightTon: 30, purchaseValue: 300000 },
    ], 6000);
    expect(result.valid).toBe(true);
    expect(result.rows.map(row => row.allocatedExpense)).toEqual([1000, 2000, 3000]);
    expect(result.rows.reduce((sum, row) => sum + row.allocatedExpense, 0)).toBe(6000);
    expect(result.rows.map(row => row.landedCost)).toEqual([101000, 202000, 303000]);
  });
  it("puts paise rounding remainder on the final block", () => {
    const result = allocateTripLandedCost([
      { id: "A", weightTon: 1, purchaseValue: 100 },
      { id: "B", weightTon: 1, purchaseValue: 100 },
      { id: "C", weightTon: 1, purchaseValue: 100 },
    ], 100);
    expect(result.rows.reduce((sum, row) => sum + row.allocatedExpense, 0)).toBe(100);
  });
  it("does not allocate when any block is missing a valid TON weight", () => {
    const result = allocateTripLandedCost([
      { id: "A", weightTon: 5, purchaseValue: 50000 },
      { id: "B", weightTon: 0, purchaseValue: 0 },
    ], 1500);
    expect(result.valid).toBe(false);
    expect(result.rows).toHaveLength(0);
  });
});

import { purchaseGst, royaltyAmount, transportAmount, reconcilePurchaseBills } from "./blockPurchaseCalculations";

describe("weight-based purchase charges", () => {
  it("calculates GST only on block weight multiplied by negotiated rate", () => {
    expect(purchaseGst(60, 10000, 5)).toBe(30000);
  });
  it("calculates royalty as total TON multiplied by royalty rate", () => {
    expect(royaltyAmount(60, 125)).toBe(7500);
  });
  it("calculates transport as TON multiplied by rate and KM", () => {
    expect(transportAmount(60, 2.5, 120)).toBe(18000);
  });
  it("returns zero for invalid negative inputs", () => {
    expect(royaltyAmount(60, -1)).toBe(0);
    expect(transportAmount(60, 2, -10)).toBe(0);
    expect(purchaseGst(60, 10000, 101)).toBe(0);
  });
});


describe("calculateBlockChargeBreakdown", () => {
  it("calculates block-level purchase charges and excludes GST from landed cost", () => {
    const result = calculateBlockChargeBreakdown([
      { id: "A", weightTon: 10, negotiatedRate: 10000 },
      { id: "B", weightTon: 20, negotiatedRate: 10000 },
    ], 5, 125, 2.5, 120, 300);
    expect(result.valid).toBe(true);
    expect(result.rows).toEqual([
      { id: "A", weightTon: 10, purchaseValue: 100000, gst: 5000, royalty: 1250, transport: 3000, otherExpense: 100, landedCost: 104350, landedCostPerTon: 10435 },
      { id: "B", weightTon: 20, purchaseValue: 200000, gst: 10000, royalty: 2500, transport: 6000, otherExpense: 200, landedCost: 208700, landedCostPerTon: 10435 },
    ]);
    expect(result.totals).toEqual({ purchaseValue: 300000, gst: 15000, royalty: 3750, transport: 9000, otherExpense: 300, landedCost: 313050 });
  });
  it("rejects missing or invalid block weights", () => {
    const result = calculateBlockChargeBreakdown([{ id: "A", weightTon: 0, negotiatedRate: 10000 }], 5, 125, 2.5, 120, 300);
    expect(result.valid).toBe(false);
    expect(result.rows).toHaveLength(0);
  });
  it("rejects invalid GST rates and negative shared expenses", () => {
    expect(calculateBlockChargeBreakdown([{ id: "A", weightTon: 1, negotiatedRate: 10 }], 101, 0, 0, 0, 0).valid).toBe(false);
    expect(calculateBlockChargeBreakdown([{ id: "A", weightTon: 1, negotiatedRate: 10 }], 0, 0, 0, 0, -1).valid).toBe(false);
  });
});


describe("purchase and transporter bill reconciliation", () => {
  it("keeps freight in the supplier payable when included in the purchase bill", () => {
    const result = reconcilePurchaseBills({ supplierInvoiceTotal: 210000, supplierExpenses: 5000, freightAmount: 12000, freightMode: "purchase_bill", paidAmount: 100000 });
    expect(result).toMatchObject({ valid: true, supplierPayable: 227000, transporterPayable: 0, totalPayable: 227000, outstanding: 127000, freightCount: 1 });
  });
  it("moves freight to the transporter payable without double counting", () => {
    const result = reconcilePurchaseBills({ supplierInvoiceTotal: 210000, supplierExpenses: 5000, freightAmount: 12000, freightMode: "transporter_bill", paidAmount: 100000 });
    expect(result).toMatchObject({ valid: true, supplierPayable: 215000, transporterPayable: 12000, totalPayable: 227000, outstanding: 127000, freightCount: 1 });
  });
  it("rejects negative or non-finite reconciliation amounts", () => {
    expect(reconcilePurchaseBills({ supplierInvoiceTotal: -1, supplierExpenses: 0, freightAmount: 0, freightMode: "purchase_bill", paidAmount: 0 }).valid).toBe(false);
    expect(reconcilePurchaseBills({ supplierInvoiceTotal: 1, supplierExpenses: 0, freightAmount: Number.NaN, freightMode: "transporter_bill", paidAmount: 0 }).valid).toBe(false);
  });
});


describe("separate creditor payment ledgers", () => {
  it("calculates supplier and transporter outstanding independently", () => {
    expect(creditorOutstanding(215000, 100000)).toBe(115000);
    expect(creditorOutstanding(12000, 5000)).toBe(7000);
  });
  it("does not allow overpayment and safely handles invalid values", () => {
    expect(creditorOutstanding(100, 125)).toBe(0);
    expect(creditorOutstanding(Number.NaN, 10)).toBe(0);
    expect(creditorOutstanding(-1, 0)).toBe(0);
  });
  it("detects duplicate references across creditor histories case-insensitively", () => {
    expect(hasDuplicatePaymentReference(" utr123 ", ["UTR123"])).toBe(true);
    expect(hasDuplicatePaymentReference("UTR999", ["UTR123"])).toBe(false);
    expect(hasDuplicatePaymentReference("   ", ["UTR123"])).toBe(false);
  });
});
