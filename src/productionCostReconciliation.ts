import { createJournalEntry, postJournalEntry, readJournal, type JournalEntry } from "./erpTransactions";

export type ProductionCostVoucherAllocation = {
  voucherJournalId: string;
  account: string;
  amount: number;
};

export type ProductionCostReconciliationResult = {
  journal: JournalEntry;
  reconciledAmount: number;
  remainingClearingCredit: number;
};

/**
 * Reclassifies already-posted source expense debits to Production Cost Clearing.
 * It does not debit an expense again: each source expense account is credited
 * and Production Cost Clearing is debited, offsetting the production absorption credit.
 */
export function reconcileProductionCostVouchers(
  storage: Storage,
  jobId: string,
  allocations: ProductionCostVoucherAllocation[],
): ProductionCostReconciliationResult {
  if (!jobId.trim()) throw new Error("A production job reference is required.");
  if (!allocations.length) throw new Error("Select at least one posted source expense voucher allocation.");

  const journal = readJournal(storage);
  const production = journal.find(entry =>
    entry.sourceId === `${jobId}:PRODUCTION-COMPLETION` && entry.type === "PRODUCTION_COMPLETION"
  );
  if (!production) throw new Error("Approve production before reconciling its source expense vouchers.");

  const clearingCredit = production.lines
    .filter(line => line.account === "Production Cost Clearing")
    .reduce((sum, line) => sum + line.credit - line.debit, 0);
  const priorForJob = journal.filter(entry =>
    entry.type === "PRODUCTION_COST_RECONCILIATION" && entry.sourceId.startsWith(`PRODUCTION-COST-RECON:${jobId}:`)
  );
  const alreadyReconciled = priorForJob.reduce((sum, entry) =>
    sum + entry.lines.filter(line => line.account === "Production Cost Clearing").reduce((n, line) => n + line.debit - line.credit, 0), 0);
  const remainingClearing = Math.round((clearingCredit - alreadyReconciled + Number.EPSILON) * 100) / 100;
  if (!(remainingClearing > 0)) throw new Error("Production Cost Clearing has no remaining credit for this job.");

  const allocatedAcrossJobs = new Map<string, number>();
  for (const entry of journal.filter(row => row.type === "PRODUCTION_COST_RECONCILIATION")) {
    const marker = entry.description.match(/\\[ALLOCATIONS:(.*?)\\]$/);
    if (!marker) continue;
    try {
      const rows = JSON.parse(marker[1]) as ProductionCostVoucherAllocation[];
      rows.forEach(row => {
        const key = `${row.voucherJournalId}|${row.account}`;
        allocatedAcrossJobs.set(key, (allocatedAcrossJobs.get(key) ?? 0) + row.amount);
      });
    } catch { throw new Error("An existing reconciliation allocation record is corrupted; resolve it before continuing."); }
  }

  const accountTotals = new Map<string, number>();
  const normalized: ProductionCostVoucherAllocation[] = [];
  let total = 0;
  for (const allocation of allocations) {
    const amount = Math.round((allocation.amount + Number.EPSILON) * 100) / 100;
    if (!allocation.voucherJournalId.trim() || !allocation.account.trim() || !Number.isFinite(amount) || amount <= 0) {
      throw new Error("Each allocation needs a source voucher, expense account and positive amount.");
    }
    const source = journal.find(entry => entry.id === allocation.voucherJournalId);
    if (!source || source.sourceModule !== "accounting" || source.type === "REVERSAL") {
      throw new Error("A selected source must be a posted accounting voucher, not a reversal or production journal.");
    }
    const available = source.lines.filter(line => line.account === allocation.account)
      .reduce((sum, line) => sum + line.debit - line.credit, 0);
    const key = `${source.id}|${allocation.account}`;
    const used = allocatedAcrossJobs.get(key) ?? 0;
    const pending = normalized.filter(row => row.voucherJournalId === source.id && row.account === allocation.account)
      .reduce((sum, row) => sum + row.amount, 0);
    if (amount > available - used - pending + 0.001) {
      throw new Error(`Allocation exceeds the remaining debit on ${allocation.account} in voucher ${source.documentNo ?? source.id}.`);
    }
    normalized.push({ voucherJournalId: source.id, account: allocation.account, amount });
    accountTotals.set(allocation.account, (accountTotals.get(allocation.account) ?? 0) + amount);
    total = Math.round((total + amount + Number.EPSILON) * 100) / 100;
  }

  if (total > remainingClearing + 0.001) {
    throw new Error("Reconciliation amount cannot exceed the remaining production cost clearing credit.");
  }
  const reconciliationSource = `PRODUCTION-COST-RECON:${jobId}:${priorForJob.length + 1}`;
  const lines = [
    { account: "Production Cost Clearing", debit: total, credit: 0 },
    ...[...accountTotals.entries()].map(([account, amount]) => ({ account, debit: 0, credit: Math.round((amount + Number.EPSILON) * 100) / 100 })),
  ];
  const entry = createJournalEntry({
    sourceId: reconciliationSource,
    sourceModule: "production",
    type: "PRODUCTION_COST_RECONCILIATION",
    date: new Date().toISOString().slice(0, 10),
    description: `Source expense voucher reclassification for production ${jobId}; [ALLOCATIONS:${JSON.stringify(normalized)}]`,
    lines,
  });
  postJournalEntry(storage, entry);
  return { journal: entry, reconciledAmount: total, remainingClearingCredit: Math.round((clearingCredit - alreadyReconciled - total + Number.EPSILON) * 100) / 100 };
}
