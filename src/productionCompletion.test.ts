import { describe, expect, it, vi } from "vitest";
import { createApproval, setApprovalStatus } from "./data";
import { readJournal } from "./erpTransactions";
import { decideProductionCompletionApproval, postProductionCompletionJournal } from "./productionCompletion";
import type { ProductionCostSnapshot } from "./data";

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; }, clear: () => values.clear(),
    getItem: key => values.get(key) ?? null, key: index => [...values.keys()][index] ?? null,
    removeItem: key => { values.delete(key); }, setItem: (key, value) => { values.set(key, String(value)); },
  } as Storage;
}
const snapshot: ProductionCostSnapshot = {
  blockCost: 1000, processingCost: 500, totalCost: 1500, slabCount: 4, totalArea: 120,
  machineCost: 200, electricityCost: 100, labourCost: 150, wastageCost: 50,
};

describe("approved production completion journal", () => {
  it("debits finished slabs and credits raw blocks plus production clearing", () => {
    const s = storage();
    const entry = postProductionCompletionJournal(s, "BLK-1", snapshot, "2027-01-01");
    expect(entry.type).toBe("PRODUCTION_COMPLETION");
    expect(entry.sourceId).toBe("BLK-1:PRODUCTION-COMPLETION");
    expect(entry.lines).toEqual([
      { account: "Inventory - Finished Slabs", debit: 1500, credit: 0 },
      { account: "Inventory - Raw Blocks", debit: 0, credit: 1000 },
      { account: "Production Cost Clearing", debit: 0, credit: 500 },
    ]);
    expect(entry.lines.reduce((sum, line) => sum + line.debit, 0)).toBe(entry.lines.reduce((sum, line) => sum + line.credit, 0));
  });

  it("is idempotent for an identical approval and does not double-post", () => {
    const s = storage();
    const first = postProductionCompletionJournal(s, "BLK-2", snapshot, "2027-01-01");
    const second = postProductionCompletionJournal(s, "BLK-2", snapshot, "2027-01-01");
    expect(second.id).toBe(first.id);
    expect(readJournal(s).filter(row => row.type === "PRODUCTION_COMPLETION")).toHaveLength(1);
  });

  it("rejects a different amount for an already-posted production job", () => {
    const s = storage();
    postProductionCompletionJournal(s, "BLK-3", snapshot);
    expect(() => postProductionCompletionJournal(s, "BLK-3", { ...snapshot, totalCost: 1600 })).toThrow(/total must equal/);
    expect(() => postProductionCompletionJournal(s, "BLK-3", { ...snapshot, processingCost: 600, totalCost: 1600 })).toThrow(/different amounts/);
  });

  it("rejects invalid, zero-cost and missing-output snapshots", () => {
    const s = storage();
    expect(() => postProductionCompletionJournal(s, "BLK-4", { ...snapshot, blockCost: -1 })).toThrow(/invalid or negative/);
    expect(() => postProductionCompletionJournal(s, "BLK-4", { ...snapshot, totalCost: 0, blockCost: 0, processingCost: 0 })).toThrow(/zero total cost/);
    expect(() => postProductionCompletionJournal(s, "BLK-4", { ...snapshot, slabCount: 0 })).toThrow(/at least one slab/);
  });

  it("supports zero block cost while still clearing processing costs", () => {
    const s = storage();
    const entry = postProductionCompletionJournal(s, "BLK-5", { ...snapshot, blockCost: 0, processingCost: 500, totalCost: 500 });
    expect(entry.lines).toEqual([
      { account: "Inventory - Finished Slabs", debit: 500, credit: 0 },
      { account: "Production Cost Clearing", debit: 0, credit: 500 },
    ]);
  });
});

describe("production approval inventory handoff", () => {
  it("publishes a production slab only when the approval handoff runs", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify({ blockCode: "BLK-APPROVE-1", slabs: [{ code: "SLB-2027-0001", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Approved", stock: "Available", block: "BLK-APPROVE-1", batch: "BAT-1", grade: "A" }] }));
    expect(s.getItem("stonexa-module-slabInventory-v1")).toBeNull();
    const { syncApprovedProductionSlabs } = await import("./productionCompletion");
    expect(syncApprovedProductionSlabs(s, "BLK-APPROVE-1", { ...snapshot, slabCount: 1, totalCost: 1500, totalArea: 50 })).toBe(1);
    const rows = JSON.parse(s.getItem("stonexa-module-slabInventory-v1") ?? "[]") as string[][];
    expect(rows.find(row => row[0] === "SLB-2027-0001")?.[5]).toBe("Available");
    expect(rows.find(row => row[0] === "SLB-2027-0001")?.[11]).toBe("₹1500.00");
  });

  it("preserves dispatched slabs and inventory from other jobs", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify({ blockCode: "BLK-APPROVE-2", slabs: [{ code: "SLB-2027-0002", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Approved", stock: "Available", block: "BLK-APPROVE-2", batch: "BAT-2", grade: "A" }] }));
    s.setItem("stonexa-module-slabInventory-v1", JSON.stringify([["SLB-2027-0002","Old","Old","10 × 5 ft","18 mm","Dispatched"],["SLB-2026-OTHER","Other","Polished","8 × 4 ft","18 mm","Available"]]));
    const { syncApprovedProductionSlabs } = await import("./productionCompletion");
    syncApprovedProductionSlabs(s, "BLK-APPROVE-2", { ...snapshot, slabCount: 1, totalCost: 1500, totalArea: 50 });
    const rows = JSON.parse(s.getItem("stonexa-module-slabInventory-v1") ?? "[]") as string[][];
    expect(rows.find(row => row[0] === "SLB-2027-0002")?.[5]).toBe("Dispatched");
    expect(rows.some(row => row[0] === "SLB-2026-OTHER")).toBe(true);
  });


  it("rejects a slab-code collision owned by another production block without changing inventory", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify({ blockCode: "BLK-CURRENT", slabs: [
      { code: "SLB-COLLISION-1", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Approved", block: "BLK-CURRENT", batch: "BAT-CURRENT", grade: "A" },
    ] }));
    const existing = [["SLB-COLLISION-1", "Other Granite", "Polished · Rack B", "10 × 5 ft", "18 mm", "Available", "BLK-OTHER", "BAT-OLD", "Manual", "A", "Rack B", "₹900.00"]];
    s.setItem("stonexa-module-slabInventory-v1", JSON.stringify(existing));
    const { syncApprovedProductionSlabs } = await import("./productionCompletion");
    expect(() => syncApprovedProductionSlabs(s, "BLK-CURRENT", { ...snapshot, slabCount: 1, totalCost: 1500, totalArea: 50 })).toThrow(/already belongs to production block BLK-OTHER/);
    expect(JSON.parse(s.getItem("stonexa-module-slabInventory-v1") ?? "[]")).toEqual(existing);
  });

  it("reopens a rejected job without deleting its recorded slabs", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify({ blockCode: "BLK-REWORK-1", started: true, paused: true, completed: true, slabs: [{ code: "SLB-2027-0003" }] }));
    const { reopenRejectedProductionJob } = await import("./productionCompletion");
    reopenRejectedProductionJob(s, "BLK-REWORK-1");
    const job = JSON.parse(s.getItem("stonexa-production-job-v1") ?? "{}") as { completed: boolean; paused: boolean; slabs: unknown[] };
    expect(job.completed).toBe(false);
    expect(job.paused).toBe(false);
    expect(job.slabs).toHaveLength(1);
  });

  it("updates the production job and block-yard reservation together", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify({ blockCode: "BLK-REOPEN-2", completed: true, paused: true, slabs: [{ code: "SLB-KEEP" }] }));
    s.setItem("stonexa-module-blockYard-v1", JSON.stringify([
      ["BLK-REOPEN-2", "Black Galaxy", "Quarry", "10", "18 mm", "Available"],
      ["BLK-OTHER", "White", "Quarry", "8", "18 mm", "Available"],
    ]));
    const { reopenRejectedProductionJob } = await import("./productionCompletion");
    reopenRejectedProductionJob(s, "BLK-REOPEN-2");
    const job = JSON.parse(s.getItem("stonexa-production-job-v1") ?? "{}") as { completed: boolean; paused: boolean; slabs: unknown[] };
    const yard = JSON.parse(s.getItem("stonexa-module-blockYard-v1") ?? "[]") as string[][];
    expect(job.completed).toBe(false);
    expect(job.paused).toBe(false);
    expect(job.slabs).toHaveLength(1);
    expect(yard[0][5]).toBe("Reserved");
    expect(yard[1][5]).toBe("Available");
  });

  it("does not reopen a job when block-yard data is corrupt", async () => {
    const s = storage();
    const originalJob = JSON.stringify({ blockCode: "BLK-REOPEN-3", completed: true, paused: true, slabs: [{ code: "SLB-KEEP" }] });
    s.setItem("stonexa-production-job-v1", originalJob);
    s.setItem("stonexa-module-blockYard-v1", "{broken-json");
    const { reopenRejectedProductionJob } = await import("./productionCompletion");
    expect(() => reopenRejectedProductionJob(s, "BLK-REOPEN-3")).toThrow(/Block-yard data is unreadable/);
    expect(s.getItem("stonexa-production-job-v1")).toBe(originalJob);
    expect(s.getItem("stonexa-module-blockYard-v1")).toBe("{broken-json");
  });

  it("does not reopen a job when block-yard rows have an invalid shape", async () => {
    const s = storage();
    const originalJob = JSON.stringify({ blockCode: "BLK-REOPEN-4", completed: true, paused: true });
    s.setItem("stonexa-production-job-v1", originalJob);
    s.setItem("stonexa-module-blockYard-v1", JSON.stringify([["BLK-REOPEN-4", 12]]));
    const { reopenRejectedProductionJob } = await import("./productionCompletion");
    expect(() => reopenRejectedProductionJob(s, "BLK-REOPEN-4")).toThrow(/Block-yard data is invalid/);
    expect(s.getItem("stonexa-production-job-v1")).toBe(originalJob);
  });

  it("fails closed if the saved job does not match the approval", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify({ blockCode: "BLK-OTHER", slabs: [] }));
    const { syncApprovedProductionSlabs } = await import("./productionCompletion");
    expect(() => syncApprovedProductionSlabs(s, "BLK-MISMATCH", snapshot)).toThrow(/does not match/);
    expect(s.getItem("stonexa-module-slabInventory-v1")).toBeNull();
  });
});


describe("production cost allocation to finished slabs", () => {
  it("allocates the approved total across slabs and reconciles exactly", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify({ blockCode: "BLK-ALLOC-1", slabs: [
      { code: "SLB-2027-0101", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Approved", stock: "Available", block: "BLK-ALLOC-1", batch: "BAT-10", grade: "A" },
      { code: "SLB-2027-0102", length: "5", width: "5", thickness: "18", polishing: "Done", qc: "Approved", stock: "Available", block: "BLK-ALLOC-1", batch: "BAT-10", grade: "A" },
    ] }));
    const { syncApprovedProductionSlabs } = await import("./productionCompletion");
    syncApprovedProductionSlabs(s, "BLK-ALLOC-1", { ...snapshot, slabCount: 2, totalCost: 1000, totalArea: 75 });
    const rows = JSON.parse(s.getItem("stonexa-module-slabInventory-v1") ?? "[]") as string[][];
    const allocated = rows.filter(row => row[0].startsWith("SLB-2027-01")).reduce((sum, row) => sum + Number(row[11].replace(/[^0-9.-]/g, "")), 0);
    expect(allocated).toBe(1000);
    expect(rows.find(row => row[0] === "SLB-2027-0101")?.[11]).toBe("₹666.67");
    expect(rows.find(row => row[0] === "SLB-2027-0102")?.[11]).toBe("₹333.33");
  });

  it("rejects inventory allocation when approved area does not match slab area", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify({ blockCode: "BLK-ALLOC-2", slabs: [
      { code: "SLB-2027-0201", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Approved", stock: "Available", block: "BLK-ALLOC-2", batch: "BAT-20", grade: "A" },
    ] }));
    const { syncApprovedProductionSlabs } = await import("./productionCompletion");
    expect(() => syncApprovedProductionSlabs(s, "BLK-ALLOC-2", { ...snapshot, slabCount: 1, totalCost: 1000, totalArea: 55 })).toThrow(/area does not match/);
    expect(s.getItem("stonexa-module-slabInventory-v1")).toBeNull();
  });
});


describe("approved slab quality and process status", () => {
  it("keeps slabs out of saleable stock until polishing and QC are both complete", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify({ blockCode: "BLK-STATUS-1", slabs: [
      { code: "SLB-2027-0301", length: "10", width: "5", thickness: "18", polishing: "Pending", qc: "Pending", grade: "Good" },
      { code: "SLB-2027-0302", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Pending", grade: "Good" },
      { code: "SLB-2027-0303", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Approved", grade: "Good" },
      { code: "SLB-2027-0304", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Rejected", grade: "Reject" },
      { code: "SLB-2027-0305", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Rework", grade: "Standard" },
    ] }));
    const { syncApprovedProductionSlabs } = await import("./productionCompletion");
    syncApprovedProductionSlabs(s, "BLK-STATUS-1", { ...snapshot, slabCount: 5, totalCost: 5000, totalArea: 250 });
    const rows = JSON.parse(s.getItem("stonexa-module-slabInventory-v1") ?? "[]") as string[][];
    const status = (id: string) => rows.find(row => row[0] === id)?.[5];
    expect(status("SLB-2027-0301")).toBe("Pending Polishing");
    expect(status("SLB-2027-0302")).toBe("QC Pending");
    expect(status("SLB-2027-0303")).toBe("Available");
    expect(status("SLB-2027-0304")).toBe("Rejected");
    expect(status("SLB-2027-0305")).toBe("QC Hold");
  });
});


describe("approval persistence failure handling", () => {
  it("reports successful approval creation and status updates", () => {
    const s = storage();
    vi.stubGlobal("localStorage", s);
    try {
      expect(createApproval("Production completion", "BLK-PERSIST-1", "1 slab", snapshot)).toBe(true);
      const approvals = JSON.parse(s.getItem("stonexa-approvals-v1") ?? "[]") as { id: string }[];
      expect(approvals).toHaveLength(1);
      expect(setApprovalStatus(approvals[0].id, "Approved")).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  it("returns false when browser storage cannot persist an approval", () => {
    const broken = { ...storage(), setItem: () => { throw new Error("quota exceeded"); } } as Storage;
    vi.stubGlobal("localStorage", broken);
    try {
      expect(createApproval("Production completion", "BLK-PERSIST-2", "1 slab", snapshot)).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });
});

describe("atomic production completion approval decision", () => {
  const oneSlabSnapshot = { ...snapshot, slabCount: 1, totalArea: 50 };
  const job = { blockCode: "BLK-ATOMIC", slabs: [{ code: "SLB-ATOMIC-1", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Approved", stock: "Available", block: "BLK-ATOMIC", batch: "BAT-1", grade: "A" }] };
  const approval = { id: "APR-ATOMIC", type: "Production completion", entity: "BLK-ATOMIC", detail: "Production ready", status: "Pending", at: "2027-01-02T08:00:00.000Z", productionCost: oneSlabSnapshot };
  it("commits journal, finished slab inventory and approval status together", () => {
    const s = storage(); s.setItem("stonexa-production-job-v1", JSON.stringify(job)); s.setItem("stonexa-approvals-v1", JSON.stringify([approval]));
    decideProductionCompletionApproval(s, approval.id, approval.entity, "Approved", oneSlabSnapshot, "2027-01-02");
    expect(readJournal(s).filter(row => row.type === "PRODUCTION_COMPLETION")).toHaveLength(1);
    expect(JSON.parse(s.getItem("stonexa-module-slabInventory-v1") ?? "[]").some((row: string[]) => row[0] === "SLB-ATOMIC-1")).toBe(true);
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") ?? "[]")[0].status).toBe("Approved");
  });
  it("does not post a journal or approve when slab inventory validation fails", () => {
    const s = storage(); s.setItem("stonexa-production-job-v1", JSON.stringify(job)); s.setItem("stonexa-module-slabInventory-v1", "{broken-json"); s.setItem("stonexa-approvals-v1", JSON.stringify([approval]));
    expect(() => decideProductionCompletionApproval(s, approval.id, approval.entity, "Approved", oneSlabSnapshot)).toThrow(/Slab inventory data is unreadable/);
    expect(readJournal(s)).toHaveLength(0); expect(s.getItem("stonexa-module-slabInventory-v1")).toBe("{broken-json");
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") ?? "[]")[0].status).toBe("Pending");
  });
  it("does not reopen a job or reject the approval when block-yard validation fails", () => {
    const s = storage(); s.setItem("stonexa-production-job-v1", JSON.stringify({ ...job, completed: true, paused: true }));
    s.setItem("stonexa-module-blockYard-v1", "{broken-json"); s.setItem("stonexa-approvals-v1", JSON.stringify([approval]));
    expect(() => decideProductionCompletionApproval(s, approval.id, approval.entity, "Rejected")).toThrow(/Block-yard data is unreadable/);
    expect(JSON.parse(s.getItem("stonexa-production-job-v1") ?? "{}").completed).toBe(true);
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") ?? "[]")[0].status).toBe("Pending");
  });
});


describe("production approval and slab identity integrity", () => {
  const oneSlabSnapshot = { ...snapshot, slabCount: 1, totalArea: 50 };
  const job = { blockCode: "BLK-ID-CHECK", slabs: [{ code: "SLB-ID-CHECK", length: "10", width: "5", thickness: "18", polishing: "Done", qc: "Approved", stock: "Available", block: "BLK-ID-CHECK", batch: "BAT-1", grade: "A" }] };
  const approval = { id: "APR-ID-CHECK", type: "Production completion", entity: "BLK-ID-CHECK", detail: "Production ready", status: "Pending", at: "2027-01-02T08:00:00.000Z", productionCost: oneSlabSnapshot };

  it("rejects duplicate production approval IDs without posting or changing status", () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify(job));
    s.setItem("stonexa-approvals-v1", JSON.stringify([approval, { ...approval, type: "Other", entity: "OTHER" }]));
    expect(() => decideProductionCompletionApproval(s, approval.id, approval.entity, "Approved", oneSlabSnapshot)).toThrow(/duplicate approval IDs/i);
    expect(readJournal(s)).toHaveLength(0);
    expect(JSON.parse(s.getItem("stonexa-approvals-v1") || "[]").every((row: { status: string }) => row.status === "Pending")).toBe(true);
    expect(s.getItem("stonexa-module-slabInventory-v1")).toBeNull();
  });

  it("rejects duplicate slab codes in the saved production job", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify({ blockCode: "BLK-DUP-SLAB", slabs: [
      { ...job.slabs[0], code: "SLB-DUP-SLAB" },
      { ...job.slabs[0], code: "SLB-DUP-SLAB" },
    ] }));
    const { syncApprovedProductionSlabs } = await import("./productionCompletion");
    expect(() => syncApprovedProductionSlabs(s, "BLK-DUP-SLAB", { ...snapshot, slabCount: 2, totalArea: 100 })).toThrow(/duplicate slab code/i);
    expect(s.getItem("stonexa-module-slabInventory-v1")).toBeNull();
  });

  it("rejects duplicate existing slab inventory codes without overwriting either row", async () => {
    const s = storage();
    s.setItem("stonexa-production-job-v1", JSON.stringify(job));
    const existing = ["SLB-ID-CHECK", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Available", "BLK-ID-CHECK"];
    s.setItem("stonexa-module-slabInventory-v1", JSON.stringify([existing, [...existing]]));
    const { syncApprovedProductionSlabs } = await import("./productionCompletion");
    expect(() => syncApprovedProductionSlabs(s, "BLK-ID-CHECK", oneSlabSnapshot)).toThrow(/duplicate slab code/i);
    expect(JSON.parse(s.getItem("stonexa-module-slabInventory-v1") || "[]")).toHaveLength(2);
  });
});
