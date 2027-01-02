import type { Page } from "./types";
import { todayISO } from "./validation";

export type VoucherDraft = {
  date: string;
  account: string;
  cashAccount: string;
  amount: string;
  narration: string;
};

export function voucherDraftForPage(page: Page, date = todayISO()): VoucherDraft {
  return {
    date,
    account: page === "contraVoucher" ? "" : page === "receiptVoucher" ? "Accounts Receivable" : "Factory Expenses",
    cashAccount: "Cash & Bank",
    amount: "",
    narration: "",
  };
}
