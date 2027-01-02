export type GstLedgerAccount = {
  name: string;
  group: "Asset" | "Liability" | "Equity" | "Income" | "Expense";
};

/**
 * Account balances in Stonexa are stored as debit minus credit.
 * Therefore input-tax asset debit balances are positive, while output-tax
 * liability credit balances are negative. Their signed sum is the net GST
 * credit (positive) or payable (negative).
 */
export function calculateNetGstPosition(
  accounts: GstLedgerAccount[],
  balances: Record<string, number>,
): number {
  return accounts.reduce((total, account) => {
    if (!/gst|cgst|sgst|igst|input tax|output tax/i.test(account.name)) return total;
    if (account.group !== "Asset" && account.group !== "Liability") return total;
    const balance = balances[account.name] ?? 0;
    return total + (Number.isFinite(balance) ? balance : 0);
  }, 0);
}
