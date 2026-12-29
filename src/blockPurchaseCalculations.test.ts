import { describe, expect, it } from "vitest";
import { blockPurchaseValue, isPaymentWithinOutstanding, supplierBillAmounts, supplierOutstanding, truckWeighment, accountingVoucherRow } from "./blockPurchaseCalculations";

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
  it("calculates GST and separate additional expenses", () => {
    expect(supplierBillAmounts({ taxableAmount: 100000, gstRate: 18, freight: 2000, loadingExpense: 500, royalty: 1000, otherExpense: 250 }))
      .toEqual({ taxable: 100000, gst: 18000, invoiceTotal: 118000, expenses: 3750, landedTotal: 121750 });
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
