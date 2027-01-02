import { describe, expect, it } from "vitest";
import { voucherDraftForPage } from "./accountingVoucherDraft";

describe("accounting voucher page draft defaults", () => {
  it("starts payment vouchers with the expense ledger", () => {
    expect(voucherDraftForPage("paymentVoucher", "2027-01-02")).toEqual({
      date: "2027-01-02",
      account: "Factory Expenses",
      cashAccount: "Cash & Bank",
      amount: "",
      narration: "",
    });
  });

  it("starts receipt vouchers with Accounts Receivable", () => {
    expect(voucherDraftForPage("receiptVoucher", "2027-01-02").account).toBe("Accounts Receivable");
  });

  it("requires an explicit destination for contra vouchers", () => {
    expect(voucherDraftForPage("contraVoucher", "2027-01-02").account).toBe("");
  });

  it("clears entered amount and narration when a voucher page is reopened", () => {
    const freshDraft = voucherDraftForPage("receiptVoucher", "2027-01-02");
    expect(freshDraft.amount).toBe("");
    expect(freshDraft.narration).toBe("");
  });
});
