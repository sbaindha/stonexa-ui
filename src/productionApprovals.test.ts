import { describe, expect, it } from "vitest";
import type { ProductionApprovalSnapshot } from "./data";
import { allocateProductionCost, createProductionApproval, processProductionApproval } from "./productionApprovals";
import { graniteDensityFromRecords } from "./data";

function storage(seed: Record<string, unknown> = {}): Storage {
  const values = new Map(Object.entries(seed).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: key => values.get(key) ?? null,
    key: index => [...values.keys()][index] ?? null,
    removeItem: key => { values.delete(key); },
    setItem: (key, value) => { values.set(key, String(value)); },
  } as Storage;
}
const job: ProductionApprovalSnapshot = {
  jobId: "JOB-TEST-1", batch: "BAT-TEST-1", blockCode: "BLK-TEST-1", granite: "Black Galaxy",
  machine: "multi", operator: "Operator A",
  slabs: [{ code: "SLB-TEST-1", length: "10", width: "5", thickness: "18", grade: "A", polishing: "Done", qc: "Approved" }],
  leftovers: [{ id: "REM-TEST-1", size: "4 × 2", note: "usable", block: "BLK-TEST-1", thickness: "18" }],
  waste: [{ qty: "76.46", reason: "Trimming" }],
  blockCost: 1000,
  densityKgPerCft: 76.46,
  processingCosts: { cutting: 50, labour: 30, polishing: 20, consumable: 10, electricity: 15, other: 5, wastage: 25 },
  submittedAt: "2027-01-01T00:00:00.000Z",
};
const baseStorage = () => storage({
  "stonexa-module-blockYard-v1": [["BLK-TEST-1", "Black Galaxy", "10 × 6 × 5", "8 MT", "Yard A · Bay 1", "Reserved", "Supplier A", "₹1,000"]],
  "stonexa-module-slabInventory-v1": [],
  "stonexa-inventory-movements-v1": [],
  "stonexa-accounting-journal-v1": [],
  "stonexa-approvals-v1": [],
  "stonexa-production-job-v1": { started: true, paused: false, completed: false },
});

describe("production approval and volume cost allocation", () => {
  it("reads only a positive density matching the selected granite from master records", () => {
    const records = [{ name: "Black Galaxy", densityKgPerCft: "82.4" }, { name: "Tan Brown", densityKgPerCft: "" }];
    expect(graniteDensityFromRecords("black galaxy", records)).toBe(82.4);
    expect(graniteDensityFromRecords("Tan Brown", records)).toBe(0);
    expect(graniteDensityFromRecords("Unknown", records)).toBe(0);
  });
  it("allocates block and processing cost by slab, remnant and waste volume and balances exactly", () => {
    const result = allocateProductionCost(job);
    expect(result.slabVolumes[0]).toBeCloseTo(2.9528, 3);
    expect(result.remnantVolumes[0]).toBeCloseTo(0.4724, 3);
    expect(result.wasteVolume).toBeCloseTo(1, 6);
    expect(result.slabCosts[0] + result.remnantCosts[0] + result.productionLoss).toBeCloseTo(result.totalCost, 2);
    expect(result.productionLoss).toBeGreaterThan(25);
    expect(result.processingCost).toBe(130);
  });

  it("requires an explicit positive granite density", () => {
    expect(() => allocateProductionCost({ ...job, densityKgPerCft: 0 })).toThrow(/verified positive granite density/);
    expect(allocateProductionCost({ ...job, densityKgPerCft: 80 }).wasteVolume).toBeCloseTo(76.46 / 80, 6);
  });

  it("persists separate cutting and polishing machine-hour and power-unit evidence in the approval payload", () => {
    const s = baseStorage();
    const withUsage: ProductionApprovalSnapshot = {
      ...job,
      machineUsage: {
        cutting: { machineCode: "MACH-CUT-01", machineName: "Block Cutter", runningHours: 2.5, powerUnits: 45 },
        polishing: { machineCode: "MACH-POL-01", machineName: "Polishing Line", runningHours: 3, powerUnits: 36 },
      },
    };
    const id = createProductionApproval(s, withUsage);
    const approval = JSON.parse(s.getItem("stonexa-approvals-v1")!)[0];
    expect(approval.id).toBe(id);
    expect(approval.payload.job.machineUsage).toEqual(withUsage.machineUsage);
  });

  it("submits a pending approval without posting stock, then atomically consumes block and posts every output and journal", () => {
    const s = baseStorage();
    const id = createProductionApproval(s, job);
    expect(JSON.parse(s.getItem("stonexa-approvals-v1")!)[0].status).toBe("Pending");
    expect(JSON.parse(s.getItem("stonexa-inventory-movements-v1")!)).toHaveLength(0);
    processProductionApproval(s, id, "Approved", "Supervisor A");
    const blocks = JSON.parse(s.getItem("stonexa-module-blockYard-v1")!);
    const slabs = JSON.parse(s.getItem("stonexa-module-slabInventory-v1")!);
    const movements = JSON.parse(s.getItem("stonexa-inventory-movements-v1")!);
    const journal = JSON.parse(s.getItem("stonexa-accounting-journal-v1")!);
    const approval = JSON.parse(s.getItem("stonexa-approvals-v1")!)[0];
    expect(blocks[0][5]).toBe("Consumed");
    expect(blocks[1][0]).toBe("REM-TEST-1");
    expect(slabs[0][0]).toBe("SLB-TEST-1");
    expect(slabs[0][5]).toBe("QC Pending");
    expect(Number(slabs[0][11].replace(/[^0-9.]/g, ""))).toBeGreaterThan(0);
    expect(movements).toHaveLength(3);
    expect(movements.map((move: { itemId: string; movement: string }) => [move.itemId, move.movement])).toEqual([
      ["BLK-TEST-1", "OUT"], ["SLB-TEST-1", "IN"], ["REM-TEST-1", "IN"],
    ]);
    expect(approval.status).toBe("Approved");
    const debit = journal[0].lines.reduce((sum: number, line: { debit: number }) => sum + line.debit, 0);
    const credit = journal[0].lines.reduce((sum: number, line: { credit: number }) => sum + line.credit, 0);
    expect(debit).toBeCloseTo(credit, 2);
    expect(journal[0].lines.find((line: { account: string }) => line.account === "Production Cost Clearing")?.credit).toBeCloseTo(155, 2);
    expect(journal[0].lines.find((line: { account: string }) => line.account === "Production Loss Expense")?.debit).toBeGreaterThan(25);
  });

  it("rejects approval atomically and releases the reserved block for correction", () => {
    const s = baseStorage();
    const id = createProductionApproval(s, job);
    processProductionApproval(s, id, "Rejected", "Supervisor A");
    expect(JSON.parse(s.getItem("stonexa-module-blockYard-v1")!)[0][5]).toBe("Available");
    expect(JSON.parse(s.getItem("stonexa-inventory-movements-v1")!)).toHaveLength(0);
    expect(JSON.parse(s.getItem("stonexa-accounting-journal-v1")!)).toHaveLength(0);
    expect(JSON.parse(s.getItem("stonexa-approvals-v1")!)[0].status).toBe("Rejected");
    expect(JSON.parse(s.getItem("stonexa-production-job-v1")!).completed).toBe(false);
  });

  it("rejects remnant without thickness before any approval posting", () => {
    const s = baseStorage();
    const invalid = { ...job, leftovers: [{ ...job.leftovers[0], thickness: "" }] };
    const id = createProductionApproval(s, invalid);
    expect(() => processProductionApproval(s, id, "Approved")).toThrow(/needs a positive thickness/);
    expect(JSON.parse(s.getItem("stonexa-approvals-v1")!)[0].status).toBe("Pending");
    expect(JSON.parse(s.getItem("stonexa-inventory-movements-v1")!)).toHaveLength(0);
  });

  it("rejects a duplicate approval request for the same pending job", () => {
    const s = baseStorage();
    createProductionApproval(s, job);
    expect(() => createProductionApproval(s, job)).toThrow(/already has a pending approval/);
  });
});
