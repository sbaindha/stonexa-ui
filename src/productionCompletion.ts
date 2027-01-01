import { commitInventoryMovementsWithChanges, commitStorageTransaction, createJournalEntry, postJournalEntry, readInventoryMovements, readJournal, type JournalEntry } from "./erpTransactions";
import { moduleDemo, slabMeasurements, type ProductionCostSnapshot } from "./data";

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

type StoredProductionSlab = {
  code?: unknown; length?: unknown; width?: unknown; thickness?: unknown;
  polishing?: unknown; qc?: unknown; stock?: unknown; block?: unknown; batch?: unknown;
  grade?: unknown; saleable?: unknown;
};

/** Publish this job's slabs only after the authorised completion approval. */
export function syncApprovedProductionSlabs(storage: Storage, jobId: string, snapshot: ProductionCostSnapshot): number {
  let job: { blockCode?: unknown; slabs?: unknown };
  try { job = JSON.parse(storage.getItem("stonexa-production-job-v1") ?? "null") as typeof job; }
  catch { throw new Error("Saved production job data is unreadable. Inventory was not updated."); }
  if (!job || job.blockCode !== jobId || !Array.isArray(job.slabs) || job.slabs.length === 0) {
    throw new Error("The saved production job does not match this approval or has no slabs.");
  }
  let yardRows: string[][] = (moduleDemo.blockYard?.rows ?? []).map(row => [...row]);
  const yardRaw = storage.getItem("stonexa-module-blockYard-v1");
  if (yardRaw !== null) {
    try {
      const parsed: unknown = JSON.parse(yardRaw);
      if (!Array.isArray(parsed) || !parsed.every(row => Array.isArray(row) && row.every(cell => typeof cell === "string"))) throw new Error();
      yardRows = parsed as string[][];
    } catch { throw new Error("Block-yard data is unreadable. Inventory was not updated."); }
  }
  const granite = yardRows.find(row => row[0] === jobId)?.[1] || "Black Galaxy";
  const key = "stonexa-module-slabInventory-v1";
  let rows: string[][] = (moduleDemo.slabInventory?.rows ?? []).map(row => [...row]);
  const raw = storage.getItem(key);
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed) || !parsed.every(row => Array.isArray(row) && row.every(cell => typeof cell === "string"))) throw new Error();
      rows = parsed as string[][];
    } catch { throw new Error("Slab inventory data is unreadable. Production approval was not completed."); }
  }
  if (!snapshot || !Number.isFinite(snapshot.totalCost) || snapshot.totalCost <= 0 || !Number.isFinite(snapshot.totalArea) || snapshot.totalArea <= 0) {
    throw new Error("Approved production cost snapshot is invalid. Inventory was not updated.");
  }
  const sourceSlabs = (job.slabs as StoredProductionSlab[]).map(slab => {
    if (!slab || typeof slab !== "object") throw new Error("A production slab record is invalid. Inventory was not updated.");
    const code = typeof slab.code === "string" ? slab.code : "";
    const length = Number(slab.length), width = Number(slab.width), thickness = Number(slab.thickness);
    const override = Number(slab.saleable);
    const area = round2(Number.isFinite(override) && override > 0 ? override : length * width);
    if (!code.startsWith("SLB-") || ![length, width, thickness, area].every(value => Number.isFinite(value) && value > 0)) {
      throw new Error("A production slab has invalid identity or dimensions. Inventory was not updated.");
    }
    return { slab, code, length, width, thickness, area };
  });
  if (snapshot.slabCount !== sourceSlabs.length) {
    throw new Error("Approved slab count does not match the saved production job. Review the job before posting inventory.");
  }
  const calculatedArea = round2(sourceSlabs.reduce((sum, item) => sum + item.area, 0));
  if (Math.abs(calculatedArea - round2(snapshot.totalArea)) > 0.01) {
    throw new Error("Approved production area does not match the saved slab dimensions. Review the job before posting inventory.");
  }
  const approvedTotalCost = round2(snapshot.totalCost);
  const unitRate = approvedTotalCost / calculatedArea;
  let allocated = 0;
  const mapped = sourceSlabs.map((item, index) => {
    const { slab, code, length, width, thickness, area } = item;
    const slabCost = index === sourceSlabs.length - 1 ? round2(approvedTotalCost - allocated) : round2(area * unitRate);
    allocated = round2(allocated + slabCost);
    const measurements = slabMeasurements(length, width, thickness);
    const polished = slab.polishing === "Done";
    return [
      code, granite, polished ? "Polished · Rack A1" : "Cutting · WIP",
      length + " × " + width + " ft", thickness + " mm",
      slab.qc === "Rejected" || slab.grade === "Reject" ? "Rejected" : slab.qc === "Rework" ? "QC Hold" : slab.polishing !== "Done" ? "Pending Polishing" : slab.qc !== "Approved" && slab.qc !== "Passed" ? "QC Pending" : "Available",
      typeof slab.block === "string" ? slab.block : jobId,
      typeof slab.batch === "string" ? slab.batch : "BAT-2026-0048",
      polished ? "Manual" : "—", typeof slab.grade === "string" ? slab.grade : "Standard",
      polished ? "Row-A · Rack A1" : "Cutting · WIP",
      "₹" + slabCost.toFixed(2), "₹" + unitRate.toFixed(4),
      measurements.volumeCft.toFixed(2), Math.round(measurements.weightKg) + " kg",
    ];
  });
  if (Math.abs(allocated - approvedTotalCost) > 0.01) {
    throw new Error("Finished slab allocation does not reconcile to the approved production total.");
  }
  const uniqueCodes = new Set<string>();
  for (const row of mapped) {
    if (uniqueCodes.has(row[0])) throw new Error(`Duplicate production slab ID: ${row[0]}.`);
    uniqueCodes.add(row[0]);
  }
  const next = [...rows];
  for (const row of mapped) {
    const index = next.findIndex(existing => existing[0] === row[0]);
    if (index >= 0) {
      const existing = next[index];
      if (existing[6] !== jobId) throw new Error(`Slab ${row[0]} already belongs to another or unknown production job.`);
      if (existing[5] !== "Dispatched") {
        const updated = [...existing];
        updated[11] = row[11];
        updated[12] = row[12];
        updated[13] = row[13];
        updated[14] = row[14];
        next[index] = updated;
      }
    } else next.push(row);
  }
  const movementRows = readInventoryMovements(storage);
  const pendingMovements: Array<{ sourceId: string; itemId: string; movement: "IN"; quantity: number; unit: string; from: string; to: string; reason: string }> = [];
  for (const row of mapped) {
    const sourceId = `${jobId}:PRODUCTION-OUTPUT:${row[0]}`;
    const existing = movementRows.find(movement => movement.sourceId === sourceId && movement.itemId === row[0] && movement.movement === "IN");
    if (existing) {
      if (existing.quantity !== 1 || existing.unit !== "pc" || existing.from !== "Production" || existing.to !== row[10]) {
        throw new Error(`Production output movement for ${row[0]} does not match the approved production record.`);
      }
      if (movementRows.some(movement => movement.reverses === existing.id)) {
        throw new Error(`Production output movement for ${row[0]} was reversed; review inventory before re-approving.`);
      }
    } else {
      if (movementRows.some(movement => movement.sourceId === sourceId && movement.itemId === row[0])) {
        throw new Error(`Production output movement for ${row[0]} has an inconsistent existing ledger entry.`);
      }
      pendingMovements.push({
        sourceId, itemId: row[0], movement: "IN", quantity: 1, unit: "pc",
        from: "Production", to: row[10], reason: `Approved production output ${jobId}`,
      });
    }
  }
  const changes = { [key]: JSON.stringify(next) };
  if (pendingMovements.length > 0) commitInventoryMovementsWithChanges(storage, changes, pendingMovements);
  else commitStorageTransaction(storage, changes, "production.inventory.sync", jobId);
  return mapped.length;
}

/** Reopen a rejected job for correction without discarding its recorded work. */
export function reopenRejectedProductionJob(storage: Storage, jobId: string): void {
  let job: Record<string, unknown>;
  try { job = JSON.parse(storage.getItem("stonexa-production-job-v1") ?? "null") as Record<string, unknown>; }
  catch { throw new Error("Saved production job data is unreadable. It was not reopened."); }
  if (!job || job.blockCode !== jobId) return;
  storage.setItem("stonexa-production-job-v1", JSON.stringify({ ...job, completed: false, paused: false }));
  const key = "stonexa-module-blockYard-v1", raw = storage.getItem(key);
  if (raw === null) return;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every(row => Array.isArray(row) && row.every(cell => typeof cell === "string"))) return;
    storage.setItem(key, JSON.stringify((parsed as string[][]).map(row => row[0] === jobId ? [...row.slice(0, 5), "Reserved", ...row.slice(6)] : row)));
  } catch { throw new Error("Block-yard data is unreadable. Production was reopened but block status needs review."); }
}
