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
  const reconciliationSource = `PRODUCTION-COST-RECON:${jobId}`;
  if (journal.some(entry => entry.sourceId === reconciliationSource && entry.type === "PRODUCTION_COST_RECONCILIATION")) {
    throw new Error("Production cost vouchers have already been reconciled for this job.");
  }

  const production = journal.find(entry =>
    entry.sourceId === `${jobId}:PRODUCTION-COMPLETION` && entry.type === "PRODUCTION_COMPLETION"
  );
  if (!production) throw new Error("Approve production before reconciling its source expense vouchers.");

  const clearingCredit = production.lines
    .filter(line => line.account === "Production Cost Clearing")
    .reduce((sum, line) => sum + line.credit - line.debit, 0);
  if (!(clearingCredit > 0)) throw new Error("Production completion has no outstanding Production Cost Clearing credit.");

  const sourceTotals = new Map<string, number>();
  const accountTotals = new Map<string, number>();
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
    const available = source.lines
      .filter(line => line.account === allocation.account)
      .reduce((sum, line) => sum + line.debit - line.credit, 0);
    const alreadyAllocated = sourceTotals.get(`${source.id}|${allocation.account}`) ?? 0;
    if (amount > available - alreadyAllocated + 0.001) {
      throw new Error(`Allocation exceeds the remaining debit on ${allocation.account} in voucher ${source.documentNo ?? source.id}.`);
    }
    sourceTotals.set(`${source.id}|${allocation.account}`, alreadyAllocated + amount);
    accountTotals.set(allocation.account, (accountTotals.get(allocation.account) ?? 0) + amount);
    total = Math.round((total + amount + Number.EPSILON) * 100) / 100;
  }

  if (total > clearingCredit + 0.001) {
    throw new Error("Reconciliation amount cannot exceed the production cost clearing credit.");
  }

  const lines = [
    { account: "Production Cost Clearing", debit: total, credit: 0 },
    ...[...accountTotals.entries()].map(([account, amount]) => ({ account, debit: 0, credit: Math.round((amount + Number.EPSILON) * 100) / 100 })),
  ];
  const entry = createJournalEntry({
    sourceId: reconciliationSource,
    sourceModule: "production",
    type: "PRODUCTION_COST_RECONCILIATION",
    date: new Date().toISOString().slice(0, 10),
    description: `Source expense voucher reclassification for production ${jobId}; vouchers: ${[...new Set(allocations.map(item => item.voucherJournalId))].join(", ")}`,
    lines,
  });
  postJournalEntry(storage, entry);
  return { journal: entry, reconciledAmount: total, remainingClearingCredit: Math.round((clearingCredit - total + Number.EPSILON) * 100) / 100 };
}
