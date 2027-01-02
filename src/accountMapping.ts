/** Maps dynamic purchase journal account names onto the configured chart of accounts. */
export function canonicalAccountName(name: string): string {
  const n = name.trim();
  if (/^accounts payable\s*-/i.test(n)) return "Accounts Payable";
  if (/^accounts receivable\s*-/i.test(n)) return "Accounts Receivable";
  if (/^supplier advances\\s*-/i.test(n)) return "Supplier Advances";
  if (/^expense\s*-/i.test(n)) return "Factory Expenses";
  if (/^cash\s*\/\s*bank$/i.test(n)) return "Cash & Bank";
  if (/^inventory\s*\/\s*purchase$/i.test(n)) return "Inventory";
  return n;
}

/** Resolves the financial statement group for a ledger account, including accounts absent from an older saved chart. */
export function accountGroupFor(name: string, chart: Map<string, { group: string; active: boolean }>): string | null {
  const canonical = canonicalAccountName(name);
  const match = chart.get(canonical.toLowerCase()) || chart.get(name.trim().toLowerCase());
  if (match) return match.active ? match.group : null;
  if (/gst input credit|input tax credit|input gst|supplier advances?/i.test(name)) return "Asset";
  if (/gst.*(payable|output)|output.*gst|payable|tds/i.test(name)) return "Liability";
  if (/expense/i.test(name)) return "Expense";
  return null;
}
