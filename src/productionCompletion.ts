import { commitStorageTransaction, createJournalEntry, postJournalEntry, readJournal, type JournalEntry } from "./erpTransactions";
import { moduleDemo, slabMeasurements, type ProductionCostSnapshot } from "./data";
import { hasCorruptFinanceStorage } from "./financeStorageIntegrity";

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
  const sourceSlabIds = new Set<string>();
  for (const item of sourceSlabs) {
    if (sourceSlabIds.has(item.code)) throw new Error(`Production job contains duplicate slab code ${item.code}. Inventory was not updated.`);
    sourceSlabIds.add(item.code);
  }
  const existingSlabIds = new Set<string>();
  for (const row of rows) {
    const code = row[0]?.trim();
    if (!code) continue;
    if (existingSlabIds.has(code)) throw new Error(`Slab inventory contains duplicate slab code ${code}. Production approval was not completed.`);
    existingSlabIds.add(code);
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
  // A slab code is a globally unique inventory identity. Never let a later
  // production job silently overwrite a slab already owned by another block.
  // row[6] is the source block reference in the slab-inventory row layout.
  for (const row of mapped) {
    const existing = rows.find(item => item[0] === row[0]);
    if (existing && existing[5] !== "Dispatched" && existing[6] && existing[6] !== jobId) {
      throw new Error(`Slab ${row[0]} already belongs to production block ${existing[6]}; it cannot be reassigned to ${jobId}.`);
    }
  }
  const next = [...rows];
  for (const row of mapped) {
    const index = next.findIndex(existing => existing[0] === row[0]);
    if (index >= 0) { if (next[index][5] !== "Dispatched") next[index] = row; }
    else next.push(row);
  }
  storage.setItem(key, JSON.stringify(next));
  return mapped.length;
}

/** Applies a production completion decision as one local-storage transaction. */
export function decideProductionCompletionApproval(storage: Storage, approvalId: string, jobId: string, decision: "Approved" | "Rejected", snapshot?: ProductionCostSnapshot, date = new Date().toISOString().slice(0, 10)): void {
  if (![approvalId, jobId].every(value => typeof value === "string" && value.trim())) throw new Error("A production approval and job reference are required.");
  const approvalKey = "stonexa-approvals-v1";
  const approvalsRaw = storage.getItem(approvalKey);
  if (hasCorruptFinanceStorage(approvalsRaw, "approvals")) throw new Error("Approval data is unreadable. The production decision was not saved.");
  const approvals = approvalsRaw === null ? [] : JSON.parse(approvalsRaw) as Array<Record<string, unknown>>;
  if (!Array.isArray(approvals) || approvals.some(row => !row || typeof row.id !== "string" || !row.id.trim())) {
    throw new Error("Production approvals contain a missing or invalid approval ID. The decision was not saved.");
  }
  const approvalIds = new Set<string>();
  for (const row of approvals) {
    const id = row.id as string;
    if (approvalIds.has(id)) throw new Error("Production approvals contain duplicate approval IDs. The decision was not saved.");
    approvalIds.add(id);
  }
  const matchingApprovals = approvals.reduce<number[]>((matches, row, index) => {
    if (row.id === approvalId && row.type === "Production completion" && row.entity === jobId && row.status === "Pending") matches.push(index);
    return matches;
  }, []);
  if (matchingApprovals.length !== 1) throw new Error("Production approval ID must identify exactly one pending approval for this job.");
  const approvalIndex = matchingApprovals[0];
  const stagedValues = new Map<string, string>();
  const stagedStorage = {
    getItem: (key: string) => stagedValues.has(key) ? stagedValues.get(key)! : storage.getItem(key),
    setItem: (key: string, value: string) => { stagedValues.set(key, String(value)); },
    removeItem: (key: string) => { stagedValues.delete(key); },
    key: (index: number) => [...stagedValues.keys()][index] ?? null,
    get length() { return stagedValues.size; }, clear: () => { stagedValues.clear(); },
  } as Storage;
  if (decision === "Approved") {
    if (!snapshot) throw new Error("The production cost snapshot is missing. Approval was not saved.");
    postProductionCompletionJournal(stagedStorage, jobId, snapshot, date);
    syncApprovedProductionSlabs(stagedStorage, jobId, snapshot);
  } else reopenRejectedProductionJob(stagedStorage, jobId);
  stagedValues.set(approvalKey, JSON.stringify(approvals.map((row, index) => index === approvalIndex ? { ...row, status: decision } : row)));
  const changes: Record<string, string> = {};
  for (const [key, value] of stagedValues) if (key !== "stonexa-transaction-log-v1") changes[key] = value;
  commitStorageTransaction(storage, changes, "production.approval." + decision.toLowerCase(), jobId);
}

/** Reopen a rejected job for correction without discarding its recorded work. */
export function reopenRejectedProductionJob(storage: Storage, jobId: string): void {
  let job: Record<string, unknown>;
  try { job = JSON.parse(storage.getItem("stonexa-production-job-v1") ?? "null") as Record<string, unknown>; }
  catch { throw new Error("Saved production job data is unreadable. It was not reopened."); }
  if (!job || job.blockCode !== jobId) return;

  const jobKey = "stonexa-production-job-v1";
  const yardKey = "stonexa-module-blockYard-v1";
  const changes: Record<string, string> = {
    [jobKey]: JSON.stringify({ ...job, completed: false, paused: false }),
  };
  const raw = storage.getItem(yardKey);
  if (raw !== null) {
    let parsed: unknown;
    try { parsed = JSON.parse(raw); }
    catch { throw new Error("Block-yard data is unreadable. Production was not reopened."); }
    if (!Array.isArray(parsed) || !parsed.every(row => Array.isArray(row) && row.every(cell => typeof cell === "string"))) {
      throw new Error("Block-yard data is invalid. Production was not reopened.");
    }
    changes[yardKey] = JSON.stringify((parsed as string[][]).map(row =>
      row[0] === jobId ? [...row.slice(0, 5), "Reserved", ...row.slice(6)] : row
    ));
  }
  commitStorageTransaction(storage, changes, "production.reopen-rejected-job", jobId);
}
