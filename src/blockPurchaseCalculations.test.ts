import { describe, expect, it } from "vitest";
import { blockPurchaseValue, isPaymentWithinOutstanding, supplierBillAmounts, supplierOutstanding, truckWeighment, accountingVoucherRow, transportAmount, allocatePurchaseLandedCosts, effectiveGstRateFromAmount, flatBlockPurchaseSharedExpenses } from "./blockPurchaseCalculations";

describe("Block Purchase calculations", () => {
  it("values block purchase by TON multiplied by negotiated rate", () => {
    expect(blockPurchaseValue(12.5, 8000)).toBe(100000);
  });
  it("returns zero for invalid or negative purchase inputs", () => {
    expect(blockPurchaseValue(-2, 8000)).toBe(0);
    expect(blockPurchaseValue(2, Number.NaN)).toBe(0);
  });
  it("reconciles truck net weight within 0.01 TON", () => {
    expect(truckWeighment(30, 8, 22.009).valid).toBe(true);
    expect(truckWeighment(30, 8, 22.011).valid).toBe(false);
  });
  it("rejects invalid truck weighment values", () => {
    expect(truckWeighment(8, 8, 0).valid).toBe(false);
    expect(truckWeighment(20, -1, 21).valid).toBe(false);
  });
  it("uses TON × rate when KM is blank/zero and TON × rate × KM when supplied", () => {
    expect(transportAmount(20, 500, 0)).toBe(10000);
    expect(transportAmount(20, 500, 100)).toBe(1000000);
  });
  it("allocates all supplier bills and non-GST expenses across every block by TON", () => {
    const result = allocatePurchaseLandedCosts(
      [{ id: "B1", weightTon: 10 }, { id: "B2", weightTon: 20 }],
      [
        { taxableAfterDiscount: 100000, freight: 3000, royalty: 1000, loadingExpense: 500 },
        { taxableAfterDiscount: 50000, freight: 2000, ownTruckFreight: 500 },
      ],
    );
    expect(result.valid).toBe(true);
    expect(result.purchaseValue).toBe(150000);
    expect(result.sharedExpenses).toBe(7000);
    expect(result.landedTotal).toBe(157000);
    expect(result.rows).toEqual([
      { id: "B1", allocatedPurchaseValue: 50000, allocatedExpenses: 2333.33, landedCost: 52333.33 },
      { id: "B2", allocatedPurchaseValue: 100000, allocatedExpenses: 4666.67, landedCost: 104666.67 },
    ]);
    expect(result.rows.reduce((sum, row) => sum + row.landedCost, 0)).toBe(result.landedTotal);
  });
  it("keeps trip-specific shared expenses on blocks assigned to that truck", () => {
    const result = allocatePurchaseLandedCosts(
      [{ id: "B1", weightTon: 10 }, { id: "B2", weightTon: 20 }],
      [{ taxableAfterDiscount: 30000, freight: 3000 }],
      { B1: 500, B2: 1000 },
    );
    expect(result.tripExpenses).toBe(1500);
    expect(result.landedTotal).toBe(34500);
    expect(result.rows.map(row => row.landedCost)).toEqual([11500, 23000]);
  });
  it("includes signed invoice round-off in landed cost without changing the GST base", () => {
    const positive = allocatePurchaseLandedCosts(
      [{ id: "B1", weightTon: 10 }, { id: "B2", weightTon: 10 }],
      [{ taxableAfterDiscount: 10000, roundOff: 0.75, freight: 200 }],
    );
    expect(positive.purchaseValue).toBe(10000.75);
    expect(positive.landedTotal).toBe(10200.75);
    expect(positive.rows.reduce((sum, row) => sum + row.landedCost, 0)).toBe(positive.landedTotal);
    const negative = allocatePurchaseLandedCosts(
      [{ id: "B1", weightTon: 10 }],
      [{ taxableAfterDiscount: 10000, roundOff: -0.5 }],
    );
    expect(negative.landedTotal).toBe(9999.5);
    expect(allocatePurchaseLandedCosts([{ id: "B1", weightTon: 10 }], [{ taxableAfterDiscount: 10, roundOff: -20 }]).valid).toBe(false);
  });
  it("rejects invalid landed-cost allocations instead of writing zero costs", () => {
    expect(allocatePurchaseLandedCosts([{ id: "B1", weightTon: 0 }], [{ taxableAfterDiscount: 100 }]).valid).toBe(false);
    expect(allocatePurchaseLandedCosts([{ id: "B1", weightTon: 1 }], [{ taxableAfterDiscount: -100 }]).valid).toBe(false);
  });
  it("rejects trip expenses for missing blocks and duplicate block IDs", () => {
    expect(allocatePurchaseLandedCosts(
      [{ id: "B1", weightTon: 10 }],
      [{ taxableAfterDiscount: 1000 }],
      { "DELETED-BLOCK": 500 },
    ).valid).toBe(false);
    expect(allocatePurchaseLandedCosts(
      [{ id: "B1", weightTon: 10 }, { id: "B1", weightTon: 5 }],
      [{ taxableAfterDiscount: 1000 }],
      { B1: 500 },
    ).valid).toBe(false);
    expect(allocatePurchaseLandedCosts(
      [{ id: " B1 ", weightTon: 10 }],
      [{ taxableAfterDiscount: 1000 }],
      { B1: 500 },
    ).valid).toBe(false);
  });
  it("derives the block-wise display rate from a manually entered GST amount", () => {
    expect(effectiveGstRateFromAmount(100000, 12345)).toBe(12.345);
    expect(effectiveGstRateFromAmount(0, 100)).toBe(0);
    expect(effectiveGstRateFromAmount(100000, -1)).toBe(0);
  });
  it("includes flat manual freight and royalty in block landed-cost allocation without double-counting rate-based charges", () => {
    expect(flatBlockPurchaseSharedExpenses({ freightAmount: 500, freightRate: 0, royaltyAmount: 200, royaltyRate: 0, loadingExpense: 100, otherExpense: 50, ownTruckFreight: 300 })).toBe(1150);
    expect(flatBlockPurchaseSharedExpenses({ freightAmount: 5000, freightRate: 250, royaltyAmount: 2000, royaltyRate: 100, loadingExpense: 100, otherExpense: 50, ownTruckFreight: 300 })).toBe(450);
  });

  it("calculates GST and separate additional expenses", () => {
    expect(supplierBillAmounts({ taxableAmount: 100000, gstRate: 18, freight: 2000, loadingExpense: 500, royalty: 1000, otherExpense: 250 }))
      .toEqual({ taxable: 100000, gst: 18000, invoiceTotal: 118000, expenses: 3750, landedTotal: 103750 });
  });

  it("keeps recoverable GST separate from inventory landed cost and supplier payable", () => {
    const bill = supplierBillAmounts({ taxableAmount: 100000, gstRate: 18, freight: 2000 });
    expect(bill.landedTotal).toBe(102000);
    expect(bill.invoiceTotal).toBe(118000);
    expect(supplierOutstanding(bill.invoiceTotal, bill.expenses, 0)).toBe(120000);
  });
  it("does not include invalid expense values in bill totals", () => {
    expect(supplierBillAmounts({ taxableAmount: 1000, gstRate: 0, freight: -20, royalty: Number.NaN }).landedTotal).toBe(1000);
  });
  it("calculates outstanding without allowing a negative balance", () => {
    expect(supplierOutstanding(118000, 2000, 50000)).toBe(70000);
    expect(supplierOutstanding(100, 0, 150)).toBe(0);
  });
  it("accepts only positive payments within the outstanding balance", () => {
    expect(isPaymentWithinOutstanding(250, 250)).toBe(true);
    expect(isPaymentWithinOutstanding(250.004, 250)).toBe(true);
    expect(isPaymentWithinOutstanding(250.01, 250)).toBe(false);
    expect(isPaymentWithinOutstanding(0, 250)).toBe(false);
  });
});

describe('accountingVoucherRow (v0.49)', () => {
  it('creates next JV voucher and dedupes identical posting', () => {
    const row = accountingVoucherRow([], 'JV', 'Shree Marbles', 'Block purchase bill INV-1', 118000, 'Credit', '2026-12-21');
    expect(row).toEqual(['JV-0001', 'Shree Marbles', 'Block purchase bill INV-1', '₹1,18,000.00', 'Credit', '2026-12-21', 'Posted']);
    expect(accountingVoucherRow([row as string[]], 'JV', 'Shree Marbles', 'Block purchase bill INV-1', 118000, 'Credit', '2026-12-21')).toBeNull();
  });
  it('continues PY numbering from seeds and rejects invalid input', () => {
    const seed = [['PY-0064', 'Shree Granite Suppliers', 'Block purchase payment', '₹ 1,80,000', 'NEFT', '26 Dec 2026', 'Posted']];
    expect(accountingVoucherRow(seed, 'PY', 'Shree Granite Suppliers', 'Transporter freight TB-1', 5000, 'Credit', '2026-12-22')?.[0]).toBe('PY-0065');
    expect(accountingVoucherRow(seed, 'PY', 'Shree Granite Suppliers', 'X', 0, 'Credit', '2026-12-22')).toBeNull();
    expect(accountingVoucherRow(seed, 'PY', '', 'X', 100, 'Credit', '2026-12-22')).toBeNull();
  });
});
