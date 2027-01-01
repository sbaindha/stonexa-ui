import type { Approval, ProductionApprovalSnapshot } from "./data";
import { commitStorageTransaction, createInventoryMovementEntry, createJournalEntry, postJournalEntriesWithChanges, readInventoryMovements } from "./erpTransactions";

const APPROVAL_KEY = "stonexa-approvals-v1";
const JOB_KEY = "stonexa-production-job-v1";
const BLOCK_KEY = "stonexa-module-blockYard-v1";
const SLAB_KEY = "stonexa-module-slabInventory-v1";
const MOVEMENT_KEY = "stonexa-inventory-movements-v1";
const money = (value: string | number | undefined): number => {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
};
const round = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;
const readRows = (storage: Storage, key: string): string[][] => {
  const raw = storage.getItem(key);
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(row => Array.isArray(row) && row.every(cell => typeof cell === "string"))) throw new Error(`Invalid inventory rows in ${key}.`);
  return parsed as string[][];
};
const dimensions = (value: string): [number, number] => {
  const nums = value.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (nums.length < 2 || nums[0] <= 0 || nums[1] <= 0) throw new Error(`Invalid dimensions: ${value}. Enter length × width in feet.`);
  return [nums[0], nums[1]];
};

export type ProductionCostAllocation = {
  slabVolumes: number[]; remnantVolumes: number[]; wasteVolume: number;
  slabCosts: number[]; remnantCosts: number[]; productionLoss: number;
  blockCost: number; processingCost: number; totalCost: number;
};

/** Allocates block and processing cost by physical output volume; waste share is expensed as production loss. */
export function allocateProductionCost(job: ProductionApprovalSnapshot): ProductionCostAllocation {
  const blockCost = money(job.blockCost);
  const costs = job.processingCosts;
  const processingCost = money(costs.cutting) + money(costs.labour) + money(costs.polishing) + money(costs.consumable) + money(costs.electricity) + money(costs.other);
  const wastageCharge = money(costs.wastage);
  if (blockCost <= 0) throw new Error("Production requires a positive recorded source-block cost.");
  if ([costs.cutting, costs.labour, costs.polishing, costs.consumable, costs.electricity ?? 0, costs.other ?? 0, costs.wastage].some(value => !Number.isFinite(value) || value < 0)) throw new Error("Production cost components must be valid non-negative amounts.");
  const slabVolumes = job.slabs.map(slab => {
    const [length, width] = dimensions(`${slab.length} × ${slab.width}`);
    const thickness = Number(slab.thickness);
    if (!Number.isFinite(thickness) || thickness <= 0) throw new Error(`Slab ${slab.code} needs a positive actual thickness in mm.`);
    return length * width * thickness / 304.8;
  });
  const remnantVolumes = job.leftovers.map(remnant => {
    const [length, width] = dimensions(remnant.size);
    const thickness = Number(remnant.thickness);
    if (!Number.isFinite(thickness) || thickness <= 0) throw new Error(`Remnant ${remnant.id} needs a positive thickness in mm.`);
    return length * width * thickness / 304.8;
  });
  // Same granite density constant used by slabMeasurements in data.ts.
  const wasteKg = job.waste.reduce((sum, item) => sum + Number(item.qty), 0);
  if (!Number.isFinite(wasteKg) || wasteKg < 0) throw new Error("Waste quantity is invalid.");
  const density = Number(job.densityKgPerCft);
  if (!Number.isFinite(density) || density <= 0) throw new Error(`A verified positive granite density is required for ${job.granite}. Set it in Granite Master.`);
  const wasteVolume = wasteKg / density;
  const totalVolume = [...slabVolumes, ...remnantVolumes].reduce((sum, value) => sum + value, 0) + wasteVolume;
  if (totalVolume <= 0) throw new Error("Production needs measurable slab, remnant or waste output.");
  if (!job.slabs.length) throw new Error("At least one slab is required to complete this cutting job.");
  const costPool = blockCost + processingCost;
  const productionLoss = round(costPool * wasteVolume / totalVolume + wastageCharge);
  const outputPool = round(costPool - costPool * wasteVolume / totalVolume);
  const outputVolumes = [...slabVolumes, ...remnantVolumes];
  const outputCosts: number[] = [];
  let allocated = 0;
  outputVolumes.forEach((volume, index) => {
    const value = index === outputVolumes.length - 1
      ? round(outputPool - allocated)
      : round(outputPool * volume / totalVolume);
    outputCosts.push(value);
    allocated = round(allocated + value);
  });
  return {
    slabVolumes, remnantVolumes, wasteVolume,
    slabCosts: outputCosts.slice(0, slabVolumes.length),
    remnantCosts: outputCosts.slice(slabVolumes.length),
    productionLoss, blockCost, processingCost,
    totalCost: round(costPool + wastageCharge),
  };
}

export function createProductionApproval(storage: Storage, job: ProductionApprovalSnapshot): string {
  if (!job.jobId.trim() || !job.blockCode.trim() || !job.slabs.length) throw new Error("Production job, source block and at least one slab are required.");
  const approvals = JSON.parse(storage.getItem(APPROVAL_KEY) ?? "[]") as Approval[];
  if (approvals.some(item => item.type === "Production completion" && item.entity === job.jobId && item.status === "Pending")) throw new Error("This production job already has a pending approval.");
  const id = `APR-PROD-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const approval: Approval = {
    id, type: "Production completion", entity: job.jobId,
    detail: `${job.blockCode} · ${job.slabs.length} slabs · ${job.leftovers.length} remnants`,
    status: "Pending", at: new Date().toISOString(), payload: { page: "production", job },
  };
  const currentJob = JSON.parse(storage.getItem(JOB_KEY) ?? "{}") as Record<string, unknown>;
  commitStorageTransaction(storage, {
    [APPROVAL_KEY]: JSON.stringify([...approvals, approval].slice(-100)),
    [JOB_KEY]: JSON.stringify({ ...currentJob, started: true, paused: false, completed: true, approvalStatus: "Pending" }),
  }, "production.completion.request", job.jobId);
  return id;
}

/** Posts source-block consumption, each finished slab/remnant, cost allocation and approval in one rollback-protected transaction. */
export function processProductionApproval(storage: Storage, approvalId: string, status: "Approved" | "Rejected", approvedBy = "Owner"): void {
  const approvals = JSON.parse(storage.getItem(APPROVAL_KEY) ?? "[]") as Approval[];
  const approval = approvals.find(item => item.id === approvalId);
  if (!approval || approval.status !== "Pending" || approval.payload?.page !== "production") throw new Error("This production approval is no longer pending or has an invalid payload.");
  const job = approval.payload.job;
  const blocks = readRows(storage, BLOCK_KEY);
  const blockIndex = blocks.findIndex(row => row[0] === job.blockCode);
  if (blockIndex < 0) throw new Error(`Source block ${job.blockCode} was not found in Block Yard.`);
  const block = [...blocks[blockIndex]];
  if (status === "Rejected") {
    if (block[5] !== "Reserved") throw new Error("Source block is not reserved for this production job.");
    block[5] = "Available";
    blocks[blockIndex] = block;
    const savedJob = JSON.parse(storage.getItem(JOB_KEY) ?? "{}") as Record<string, unknown>;
    commitStorageTransaction(storage, {
      [BLOCK_KEY]: JSON.stringify(blocks),
      [JOB_KEY]: JSON.stringify({ ...savedJob, started: false, paused: false, completed: false, approvalStatus: "Rejected" }),
      [APPROVAL_KEY]: JSON.stringify(approvals.map(item => item.id === approvalId ? { ...item, status } : item)),
    }, "production.completion.reject", job.jobId);
    return;
  }
  if (block[5] !== "Reserved") throw new Error("Source block must still be Reserved before production can be approved.");
  const storedBlockCost = money(block[7]);
  if (storedBlockCost > 0 && Math.abs(storedBlockCost - money(job.blockCost)) > 0.01) throw new Error("Source block book cost differs from the production cost snapshot. Reconcile the block cost before approval.");
  const allocation = allocateProductionCost(job);
  const slabs = readRows(storage, SLAB_KEY);
  const existingMovements = readInventoryMovements(storage);
  const outputIds = [...job.slabs.map(item => item.code), ...job.leftovers.map(item => item.id)];
  if (new Set(outputIds).size !== outputIds.length) throw new Error("Production output contains duplicate item IDs.");
  if (job.slabs.some(item => slabs.some(row => row[0] === item.code)) || job.leftovers.some(item => blocks.some(row => row[0] === item.id))) throw new Error("A production output ID already exists in inventory.");
  const allItems = [job.blockCode, ...outputIds];
  if (existingMovements.some(move => move.sourceId === job.jobId && allItems.includes(move.itemId))) throw new Error("Production movements already exist for this job.");
  const location = block[4] || "Block Yard";
  block[5] = "Consumed";
  blocks[blockIndex] = block;
  const movements = [createInventoryMovementEntry({
    sourceId: job.jobId, itemId: job.blockCode, movement: "OUT", quantity: 1, unit: "pc",
    from: location, to: "Production", reason: `Source block consumed for ${job.batch}`,
  })];
  const nextSlabs = [...slabs];
  let rejectedSlabCost = 0;
  job.slabs.forEach((slab, index) => {
    const volume = allocation.slabVolumes[index];
    const area = Number(slab.length) * Number(slab.width);
    const cost = allocation.slabCosts[index];
    const rate = area > 0 ? cost / area : 0;
    const rejected = slab.qc === "Rejected" || slab.grade === "Reject";
    if (rejected) rejectedSlabCost = round(rejectedSlabCost + cost);
    nextSlabs.push([
      slab.code, job.granite, `${slab.polishing === "Done" ? "Polished" : "Unpolished"} · ${rejected ? "Rejected" : "QC Pending"}`,
      `${slab.length} × ${slab.width} ft`, `${slab.thickness} mm`, rejected ? "Rejected" : "QC Pending",
      job.blockCode, job.batch, slab.polishing === "Done" ? "Manual" : "—", slab.grade,
      "QC Pending", `₹${cost.toFixed(2)}`, `₹${rate.toFixed(2)}`, volume.toFixed(4),
      (volume * job.densityKgPerCft).toFixed(2) + " kg",
    ]);
    movements.push(createInventoryMovementEntry({
      sourceId: job.jobId, itemId: slab.code, movement: "IN", quantity: 1, unit: "pc",
      from: "Production", to: rejected ? "Rejected Stock" : "QC Pending", reason: `Production output from ${job.blockCode}`,
    }));
  });
  job.leftovers.forEach((remnant, index) => {
    const volume = allocation.remnantVolumes[index];
    const cost = allocation.remnantCosts[index];
    const weight = volume * job.densityKgPerCft;
    blocks.push([
      remnant.id, job.granite, remnant.size + ` × ${remnant.thickness} mm`, weight.toFixed(2) + " kg",
      "Yard B · Remnant", "Available", job.blockCode, `₹${cost.toFixed(2)}`,
    ]);
    movements.push(createInventoryMovementEntry({
      sourceId: job.jobId, itemId: remnant.id, movement: "IN", quantity: 1, unit: "pc",
      from: "Production", to: "Yard B · Remnant", reason: `Usable remnant from ${job.blockCode}`,
    }));
  });
  const processing = allocation.processingCost;
  const journal = createJournalEntry({
    sourceId: job.jobId + ":PRODUCTION-COMPLETION", sourceModule: "production", type: "PRODUCTION_COMPLETION",
    date: new Date().toISOString().slice(0, 10), description: `Production completion ${job.jobId} · ${job.blockCode}`,
    lines: [
      { account: "Inventory - Finished Slabs", debit: round(allocation.slabCosts.reduce((sum, value, index) => sum + (job.slabs[index].qc === "Rejected" || job.slabs[index].grade === "Reject" ? 0 : value), 0)), credit: 0 },
      { account: "Inventory - Usable Remnants", debit: round(allocation.remnantCosts.reduce((sum, value) => sum + value, 0)), credit: 0 },
      { account: "Production Loss Expense", debit: round(allocation.productionLoss + rejectedSlabCost), credit: 0 },
      { account: "Inventory - Raw Blocks", debit: 0, credit: allocation.blockCost },
      { account: "Production Cost Clearing", debit: 0, credit: round(processing + money(job.processingCosts.electricity) + money(job.processingCosts.other) + money(job.processingCosts.wastage)) },
    ],
  });
  const nextApprovals = approvals.map(item => item.id === approvalId ? { ...item, status: "Approved" } : item);
  const savedJob = JSON.parse(storage.getItem(JOB_KEY) ?? "{}") as Record<string, unknown>;
  postJournalEntriesWithChanges(storage, [journal], {
    [BLOCK_KEY]: JSON.stringify(blocks),
    [SLAB_KEY]: JSON.stringify(nextSlabs),
    [MOVEMENT_KEY]: JSON.stringify([...existingMovements, ...movements]),
    [APPROVAL_KEY]: JSON.stringify(nextApprovals),
    [JOB_KEY]: JSON.stringify({ ...savedJob, completed: true, approvalStatus: "Approved", approvedBy, approvedAt: new Date().toISOString() }),
  }, "production.completion.approve.with-stock-and-accounting", job.jobId);
}
