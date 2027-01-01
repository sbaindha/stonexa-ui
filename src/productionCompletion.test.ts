import { describe, expect, it } from "vitest";
import { readJournal } from "./erpTransactions";
import { postProductionCompletionJournal } from "./productionCompletion";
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