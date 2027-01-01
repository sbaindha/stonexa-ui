import { createJournalEntry, postJournalEntry, readJournal, type JournalEntry } from "./erpTransactions";
import type { ProductionCostSnapshot } from "./data";

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const validMoney = (value: number) => Number.isFinite(value) && value >= 0;

/**
 * Posts the approved production cost as a balanced double-entry journal.
 * Raw block cost is credited out of raw inventory; processing cost is credited
 * to Production Cost Clearing so source expense vouchers can be reclassified.
 */
export function postProductionCompletionJournal(
  storage: Storage,
  jobId: string,
  snapshot: ProductionCostSnapshot,
  date = new Date().toISOString().slice(0, 10),
): JournalEntry {
  if (typeof jobId !== "string" || !jobId.trim()) throw new Error("A production job reference is required.");
  if (!snapshot || ![
    snapshot.blockCost, snapshot.processingCost, snapshot.totalCost, snapshot.slabCount,
    snapshot.totalArea, snapshot.machineCost, snapshot.electricityCost, snapshot.labourCost, snapshot.wastageCost,
  ].every(validMoney)) throw new Error("Production cost snapshot contains an invalid or negative value.");
  const blockCost = round2(snapshot.blockCost);
  const processingCost = round2(snapshot.processingCost);
  const totalCost = round2(snapshot.totalCost);
  if (Math.abs(totalCost - round2(blockCost + processingCost)) > 0.01) {
    throw new Error("Production total must equal raw block cost plus processing cost.");
  }
  if (totalCost <= 0) throw new Error("Production completion cannot be approved with a zero total cost.");
  if (snapshot.slabCount <= 0 || snapshot.totalArea <= 0) {
    throw new Error("Production completion requires at least one slab and positive saleable area.");
  }

  const sourceId = jobId + ":PRODUCTION-COMPLETION";
  const existing = readJournal(storage).find(row => row.sourceId === sourceId && row.type === "PRODUCTION_COMPLETION");
  const lines = [
    { account: "Inventory - Finished Slabs", debit: totalCost, credit: 0 },
    ...(blockCost > 0 ? [{ account: "Inventory - Raw Blocks", debit: 0, credit: blockCost }] : []),
    ...(processingCost > 0 ? [{ account: "Production Cost Clearing", debit: 0, credit: processingCost }] : []),
  ];
  if (existing) {
    const same = existing.lines.length === lines.length && lines.every(line =>
      existing.lines.some(row => row.account === line.account && round2(row.debit) === round2(line.debit) && round2(row.credit) === round2(line.credit)),
    );
    if (!same) throw new Error("A production completion journal already exists with different amounts. Review it before approving again.");
    return existing;
  }

  const entry = createJournalEntry({
    sourceId, sourceModule: "production", type: "PRODUCTION_COMPLETION", date,
    description: "Approved production " + jobId + ": " + snapshot.slabCount + " slabs, " + snapshot.totalArea.toFixed(2) + " sq.ft; block cost Rs " + blockCost.toFixed(2) + "; processing cost Rs " + processingCost.toFixed(2) + ".",
    lines,
  });
  const posted = postJournalEntry(storage, entry);
  if (!posted.ok) throw new Error("Production completion journal already exists. Refresh and review the existing entry.");
  return entry;
}