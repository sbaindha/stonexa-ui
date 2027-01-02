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

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const markerPattern = /\[ALLOCATIONS:(.*?)\]$/;

function isEffectivelyReversed(entry: JournalEntry, journal: JournalEntry[], path = new Set<string>()): boolean {
  if (path.has(entry.id)) throw new Error("A journal reversal chain is corrupted; resolve it before reconciling production costs.");
  const nextPath = new Set(path);
  nextPath.add(entry.id);
  return journal
    .filter(candidate => candidate.type === "REVERSAL" && candidate.reverses === entry.id)
    .some(reversal => !isEffectivelyReversed(reversal, journal, nextPath));
}

function reversalDescendants(entryId: string, journal: JournalEntry[], path = new Set<string>()): JournalEntry[] {
  if (path.has(entryId)) throw new Error("A journal reversal chain is corrupted; resolve it before reconciling production costs.");
  const nextPath = new Set(path);
  nextPath.add(entryId);
  const direct = journal.filter(candidate => candidate.type === "REVERSAL" && candidate.reverses === entryId);
  return direct.flatMap(reversal => [reversal, ...reversalDescendants(reversal.id, journal, nextPath)]);
}

function isAllocation(value: unknown): value is ProductionCostVoucherAllocation {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.voucherJournalId === "string" && row.voucherJournalId.trim().length > 0
    && typeof row.account === "string" && row.account.trim().length > 0
    && typeof row.amount === "number" && Number.isFinite(row.amount) && row.amount > 0;
}

/** Reclassifies already-posted expense debits without posting a second expense. */
export function reconcileProductionCostVouchers(
  storage: Storage,
  jobId: string,
  allocations: ProductionCostVoucherAllocation[],
): ProductionCostReconciliationResult {
  if (typeof jobId !== "string" || !jobId.trim()) throw new Error("A production job reference is required.");
  if (!Array.isArray(allocations) || allocations.length === 0) {
    throw new Error("Select at least one posted source expense voucher allocation.");
  }

  const journal = readJournal(storage);
  const production = journal.find(entry =>
    entry.sourceId === `${jobId}:PRODUCTION-COMPLETION` && entry.type === "PRODUCTION_COMPLETION"
  );
  if (!production) throw new Error("Approve production before reconciling its source expense vouchers.");

  const clearingCredit = money(production.lines
    .filter(line => line.account === "Production Cost Clearing")
    .reduce((sum, line) => sum + line.credit - line.debit, 0));
  const priorForJob = journal.filter(entry =>
    entry.type === "PRODUCTION_COST_RECONCILIATION"
    && (entry.sourceId === `PRODUCTION-COST-RECON:${jobId}`
      || entry.sourceId.startsWith(`PRODUCTION-COST-RECON:${jobId}:`))
  );
  const activePriorForJob = priorForJob.filter(entry => !isEffectivelyReversed(entry, journal));
  const alreadyReconciled = money(activePriorForJob.reduce((sum, entry) =>
    sum + entry.lines.filter(line => line.account === "Production Cost Clearing")
      .reduce((n, line) => n + line.debit - line.credit, 0), 0));
  const remainingClearing = money(clearingCredit - alreadyReconciled);
  if (!(remainingClearing > 0)) throw new Error("Production Cost Clearing has no remaining credit for this job.");

  // Legacy entries have no source-voucher mapping. Fail closed rather than permit
  // an old allocation to be silently counted as zero and reused across jobs.
  const allocatedAcrossJobs = new Map<string, number>();
  for (const entry of journal.filter(row => row.type === "PRODUCTION_COST_RECONCILIATION" && !isEffectivelyReversed(row, journal))) {
    const marker = typeof entry.description === "string" ? entry.description.match(markerPattern) : null;
    if (!marker) {
      throw new Error("A legacy reconciliation has no voucher allocation details. Review and migrate that entry before creating another reconciliation.");
    }
    let rows: unknown;
    try { rows = JSON.parse(marker[1]); }
    catch { throw new Error("An existing reconciliation allocation record is corrupted; resolve it before continuing."); }
    if (!Array.isArray(rows) || !rows.every(isAllocation)) {
      throw new Error("An existing reconciliation allocation record is corrupted; resolve it before continuing.");
    }
    for (const row of rows) {
      const key = `${row.voucherJournalId}| ${row.account}`;
      allocatedAcrossJobs.set(key, money((allocatedAcrossJobs.get(key) ?? 0) + row.amount));
    }
  }

  const accountTotals = new Map<string, number>();
  const pending = new Map<string, number>();
  const normalized: ProductionCostVoucherAllocation[] = [];
  let total = 0;
  for (const allocation of allocations) {
    if (!allocation || typeof allocation.voucherJournalId !== "string" || typeof allocation.account !== "string"
      || typeof allocation.amount !== "number" || !Number.isFinite(allocation.amount) || allocation.amount <= 0) {
      throw new Error("Each allocation needs a source voucher, expense account and positive amount.");
    }
    const amount = money(allocation.amount);
    if (!allocation.voucherJournalId.trim() || !allocation.account.trim() || amount <= 0) {
      throw new Error("Each allocation needs a source voucher, expense account and positive amount.");
    }
    const source = journal.find(entry => entry.id === allocation.voucherJournalId);
    if (!source || source.sourceModule !== "accounting" || !/expense|salary|payroll|utility|maintenance/i.test(source.type)
      || source.type === "REVERSAL") {
      throw new Error("A selected source must be a posted accounting voucher, not a reversal or production journal.");
    }
    const sourceReversals = reversalDescendants(source.id, journal);
    const available = money([
      ...source.lines,
      ...sourceReversals.flatMap(entry => entry.lines),
    ].filter(line => line.account === allocation.account)
      .reduce((sum, line) => sum + line.debit - line.credit, 0));
    const key = `${source.id}| ${allocation.account}`;
    const used = allocatedAcrossJobs.get(key) ?? 0;
    const pendingAmount = pending.get(key) ?? 0;
    if (amount > available - used - pendingAmount + 0.001) {
      throw new Error(`Allocation exceeds the remaining debit on ${allocation.account} in voucher ${source.id}.`);
    }
    pending.set(key, money(pendingAmount + amount));
    normalized.push({ voucherJournalId: source.id, account: allocation.account, amount });
    accountTotals.set(allocation.account, money((accountTotals.get(allocation.account) ?? 0) + amount));
    total = money(total + amount);
  }

  if (total > remainingClearing + 0.001) {
    throw new Error("Reconciliation amount cannot exceed the remaining production cost clearing credit.");
  }

  const sourcePrefix = `PRODUCTION-COST-RECON:${jobId}:`;
  const sequenceNumbers = priorForJob.map(entry => {
    if (entry.sourceId === `PRODUCTION-COST-RECON:${jobId}`) return 1;
    const suffix = entry.sourceId.startsWith(sourcePrefix) ? entry.sourceId.slice(sourcePrefix.length) : "";
    const sequence = Number(suffix);
    return Number.isInteger(sequence) && sequence > 0 ? sequence : 1;
  });
  const nextSequence = Math.max(0, ...sequenceNumbers) + 1;
  const entry = createJournalEntry({
    sourceId: `PRODUCTION-COST-RECON:${jobId}:${nextSequence}`,
    sourceModule: "production",
    type: "PRODUCTION_COST_RECONCILIATION",
    date: new Date().toISOString().slice(0, 10),
    description: `Source expense voucher reclassification for production ${jobId}; [ALLOCATIONS:${JSON.stringify(normalized)}]`,
    lines: [
      { account: "Production Cost Clearing", debit: total, credit: 0 },
      ...[...accountTotals.entries()].map(([account, amount]) => ({ account, debit: 0, credit: amount })),
    ],
  });
  const posted = postJournalEntry(storage, entry);
  if (!posted.ok) throw new Error("This production reconciliation sequence already exists. Refresh the journal and retry.");
  return { journal: entry, reconciledAmount: total, remainingClearingCredit: money(remainingClearing - total) };
}
