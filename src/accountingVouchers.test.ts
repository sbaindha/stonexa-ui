import { describe, expect, it } from "vitest";
import { buildVoucherJournalLines } from "./accountingVouchers";

const groups = new Map([
  ["Cash & Bank", "Asset"],
  ["Bank Account", "Asset"],
  ["Factory Expenses", "Expense"],
  ["Accounts Receivable", "Asset"],
  ["Sales Revenue", "Income"],
] as const);

describe("accounting voucher journal lines", () => {
  it("debits expense and credits bank for a payment", () => {
    expect(buildVoucherJournalLines("PAYMENT", "Factory Expenses", "Cash & Bank", 1250, groups)).toEqual([
      { account: "Factory Expenses", debit: 1250, credit: 0 },
      { account: "Cash & Bank", debit: 0, credit: 1250 },
    ]);
  });
  it("debits bank and credits the receipt ledger for a receipt", () => {
    expect(buildVoucherJournalLines("RECEIPT", "Sales Revenue", "Cash & Bank", 500, groups)).toEqual([
      { account: "Cash & Bank", debit: 500, credit: 0 },
      { account: "Sales Revenue", debit: 0, credit: 500 },
    ]);
  });
  it("allows contra only between distinct asset accounts", () => {
    expect(buildVoucherJournalLines("CONTRA", "Bank Account", "Cash & Bank", 200, groups)).toHaveLength(2);
    expect(() => buildVoucherJournalLines("CONTRA", "Factory Expenses", "Cash & Bank", 200, groups)).toThrow(/asset accounts/i);
  });
  it("rejects invalid amount, same account and unknown account", () => {
    expect(() => buildVoucherJournalLines("PAYMENT", "Factory Expenses", "Cash & Bank", 0, groups)).toThrow(/greater than zero/i);
    expect(() => buildVoucherJournalLines("RECEIPT", "Cash & Bank", "Cash & Bank", 10, groups)).toThrow(/different accounts/i);
    expect(() => buildVoucherJournalLines("PAYMENT", "Missing", "Cash & Bank", 10, groups)).toThrow(/must exist/i);
    expect(() => buildVoucherJournalLines("PAYMENT", "Factory Expenses", "Sales Revenue", 10, groups)).toThrow(/asset account/i);
  });
});
