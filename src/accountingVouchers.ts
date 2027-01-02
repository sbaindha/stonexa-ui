import type { JournalLine } from "./erpTransactions";

export type VoucherKind = "PAYMENT" | "RECEIPT" | "CONTRA";
export type LedgerGroup = "Asset" | "Liability" | "Equity" | "Income" | "Expense";

/** Build balanced voucher lines for the frontend accounting journal. */
export function buildVoucherJournalLines(
  kind: VoucherKind,
  selectedAccount: string,
  cashAccount: string,
  amount: number,
  groups: ReadonlyMap<string, LedgerGroup>,
): JournalLine[] {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Voucher amount must be greater than zero.");
  if (!selectedAccount.trim() || !cashAccount.trim()) throw new Error("Both ledger accounts are required.");
  if (selectedAccount === cashAccount) throw new Error("Select two different accounts.");
  if (!groups.has(selectedAccount) || !groups.has(cashAccount)) throw new Error("Both accounts must exist in the active chart of accounts.");
  if (groups.get(cashAccount) !== "Asset" || !/cash|bank/i.test(cashAccount)) throw new Error("Cash/Bank ledger must be an Asset account named for cash or bank.");
  if (kind === "CONTRA" && (groups.get(selectedAccount) !== "Asset" || !/cash|bank/i.test(selectedAccount))) {
    throw new Error("Contra voucher requires two Cash/Bank asset accounts.");
  }
  const debitAccount = kind === "RECEIPT" ? cashAccount : selectedAccount;
  const creditAccount = kind === "RECEIPT" ? selectedAccount : cashAccount;
  return [
    { account: debitAccount, debit: amount, credit: 0 },
    { account: creditAccount, debit: 0, credit: amount },
  ];
}
