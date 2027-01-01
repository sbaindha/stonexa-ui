import { describe, expect, it } from "vitest";
import { processStockApproval } from "./stockApprovals";

function memoryStorage(seed: Record<string, unknown> = {}): Storage {
  const data = new Map(Object.entries(seed).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: key => data.get(key) ?? null,
    key: index => [...data.keys()][index] ?? null,
    removeItem: key => { data.delete(key); },
    setItem: (key, value) => { data.set(key, value); },
  } as Storage;
}
const approval = (page: "stockTransfer" | "stockAdjustment", row: string[]) => [{ id: "APR-1", type: page === "stockTransfer" ? "Stock transfer" : "Stock adjustment", entity: row[0], detail: "test", status: "Pending", at: "2027-01-01T00:00:00.000Z", payload: { page, row } }];

describe("stock approval posting", () => {
  it("updates the actual slab location and appends a linked stock movement atomically", () => {
    const storage = memoryStorage({
      "stonexa-approvals-v1": approval("stockTransfer", ["TRF-TEST", "SLB-0421", "Row-A · Rack A1", "Finished Goods Warehouse", "01 Jan 2027", "Owner", "Pending", "—"]),
      "stonexa-module-slabInventory-v1": [["SLB-0421", "Black Galaxy", "Polished · Row-A · Rack A1", "10 × 5 ft", "18 mm", "Available", "BLK-1", "CUT-1", "Manual", "A", "Row-A · Rack A1", "₹6,000"]],
      "stonexa-module-stockTransfer-v1": [["TRF-TEST", "SLB-0421", "Row-A · Rack A1", "Finished Goods Warehouse", "01 Jan 2027", "Owner", "Pending", "—"]],
      "stonexa-inventory-movements-v1": [],
    });
    processStockApproval(storage, "APR-1", "Approved");
    const slab = JSON.parse(storage.getItem("stonexa-module-slabInventory-v1")!);
    const transfer = JSON.parse(storage.getItem("stonexa-module-stockTransfer-v1")!);
    const movements = JSON.parse(storage.getItem("stonexa-inventory-movements-v1")!);
    expect(slab[0][10]).toBe("Finished Goods Warehouse");
    expect(slab[0][2]).toContain("Finished Goods Warehouse");
    expect(transfer[0][6]).toBe("Approved");
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ sourceId: "TRF-TEST", itemId: "SLB-0421", from: "Row-A · Rack A1", to: "Finished Goods Warehouse" });
    expect(JSON.parse(storage.getItem("stonexa-approvals-v1")!)[0].status).toBe("Approved");
  });

  it("refuses a transfer when the recorded source does not match current stock location", () => {
    const storage = memoryStorage({
      "stonexa-approvals-v1": approval("stockTransfer", ["TRF-TEST", "SLB-0421", "Wrong Location", "Finished Goods Warehouse", "01 Jan 2027", "Owner", "Pending", "—"]),
      "stonexa-module-slabInventory-v1": [["SLB-0421", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Available", "BLK-1", "CUT-1", "Manual", "A", "Rack A1", "₹6,000"]],
      "stonexa-module-stockTransfer-v1": [["TRF-TEST", "SLB-0421", "Wrong Location", "Finished Goods Warehouse", "01 Jan 2027", "Owner", "Pending", "—"]],
      "stonexa-inventory-movements-v1": [],
    });
    expect(() => processStockApproval(storage, "APR-1", "Approved")).toThrow(/does not match From location/);
    expect(JSON.parse(storage.getItem("stonexa-approvals-v1")!)[0].status).toBe("Pending");
    expect(JSON.parse(storage.getItem("stonexa-inventory-movements-v1")!)).toHaveLength(0);
  });

  it("writes off one existing slab and rejects unsupported positive adjustments", () => {
    const storage = memoryStorage({
      "stonexa-approvals-v1": approval("stockAdjustment", ["ADJ-TEST", "01 Jan 2027", "SLB-0421", "Damage", "-1 pc", "Pending"]),
      "stonexa-module-slabInventory-v1": [["SLB-0421", "Black Galaxy", "Polished · Rack A1", "10 × 5 ft", "18 mm", "Available", "BLK-1", "CUT-1", "Manual", "A", "Rack A1", "₹6,000"]],
      "stonexa-module-stockAdjustment-v1": [["ADJ-TEST", "01 Jan 2027", "SLB-0421", "Damage", "-1 pc", "Pending"]],
      "stonexa-inventory-movements-v1": [],
    });
    processStockApproval(storage, "APR-1", "Approved");
    expect(JSON.parse(storage.getItem("stonexa-module-slabInventory-v1")!)[0][5]).toBe("Written Off");
    expect(JSON.parse(storage.getItem("stonexa-inventory-movements-v1")!)[0]).toMatchObject({ movement: "OUT", itemId: "SLB-0421", quantity: 1 });
    const journal = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(journal[0].lines).toEqual([
      { account: "Inventory Write-off Expense", debit: 6000, credit: 0 },
      { account: "Inventory", debit: 0, credit: 6000 },
    ]);

    const positive = memoryStorage({ "stonexa-approvals-v1": approval("stockAdjustment", ["ADJ-POS", "01 Jan 2027", "SLB-NEW", "Count correction", "+1 pc", "Pending"]) });
    expect(() => processStockApproval(positive, "APR-1", "Approved")).toThrow(/New inventory item requires granite/);
  });
});

describe("positive stock adjustment", () => {
  it("creates a new block in pending-inspection status and posts an IN movement only after approval", () => {
    const storage = memoryStorage({
      "stonexa-approvals-v1": approval("stockAdjustment", ["ADJ-BLOCK", "01 Jan 2027", "BLK-NEW-01", "Opening stock", "+1 pc", "Pending", "Block", "Black Galaxy", "10 × 6 × 5 ft", "", "Yard A · Bay 08", "₹125000", "8.2 MT"]),
      "stonexa-module-stockAdjustment-v1": [["ADJ-BLOCK", "01 Jan 2027", "BLK-NEW-01", "Opening stock", "+1 pc", "Pending"]],
      "stonexa-module-blockYard-v1": [], "stonexa-module-slabInventory-v1": [], "stonexa-inventory-movements-v1": [],
    });
    processStockApproval(storage, "APR-1", "Approved", "Owner");
    const blocks = JSON.parse(storage.getItem("stonexa-module-blockYard-v1")!);
    const moves = JSON.parse(storage.getItem("stonexa-inventory-movements-v1")!);
    expect(blocks[0]).toEqual(["BLK-NEW-01", "Black Galaxy", "10 × 6 × 5 ft", "8.2 MT", "Yard A · Bay 08", "Pending Inspection", "Stock Adjustment", "₹125000"]);
    expect(moves[0]).toMatchObject({ sourceId: "ADJ-BLOCK", itemId: "BLK-NEW-01", movement: "IN", quantity: 1, from: "Stock Adjustment", to: "Yard A · Bay 08" });
    expect(JSON.parse(storage.getItem("stonexa-module-stockAdjustment-v1")!)[0][5]).toBe("Approved");
    const journal = JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!);
    expect(journal[0].lines).toEqual([
      { account: "Inventory", debit: 125000, credit: 0 },
      { account: "Stock Adjustment Gain", debit: 0, credit: 125000 },
    ]);
  });

  it("creates a new slab as QC Pending, without making it saleable", () => {
    const storage = memoryStorage({
      "stonexa-approvals-v1": approval("stockAdjustment", ["ADJ-SLAB", "01 Jan 2027", "SLB-NEW-01", "Found stock", "+1 pc", "Pending", "Slab", "Black Galaxy", "10 × 5 ft", "18 mm", "Row-C · Rack C1", "₹6200", "", "Mirror Gloss", "A", "BLK-0012"]),
      "stonexa-module-stockAdjustment-v1": [["ADJ-SLAB", "01 Jan 2027", "SLB-NEW-01", "Found stock", "+1 pc", "Pending"]],
      "stonexa-module-blockYard-v1": [], "stonexa-module-slabInventory-v1": [], "stonexa-inventory-movements-v1": [],
    });
    processStockApproval(storage, "APR-1", "Approved", "Owner");
    const slabs = JSON.parse(storage.getItem("stonexa-module-slabInventory-v1")!);
    expect(slabs[0].slice(0, 6)).toEqual(["SLB-NEW-01", "Black Galaxy", "Mirror Gloss · Row-C · Rack C1", "10 × 5 ft", "18 mm", "QC Pending"]);
    expect(JSON.parse(storage.getItem("stonexa-inventory-movements-v1")!)[0]).toMatchObject({ movement: "IN", itemId: "SLB-NEW-01", quantity: 1 });
    expect(JSON.parse(storage.getItem("stonexa-accounting-journal-v1")!)[0].lines[0]).toMatchObject({ account: "Inventory", debit: 6200, credit: 0 });
  });

  it("rejects duplicate new item IDs and leaves approval pending", () => {
    const storage = memoryStorage({
      "stonexa-approvals-v1": approval("stockAdjustment", ["ADJ-DUP", "01 Jan 2027", "BLK-0012", "Opening stock", "+1 pc", "Pending", "Block", "Black Galaxy", "10 × 6 × 5 ft", "", "Yard A", "₹100000", "8 MT"]),
      "stonexa-module-stockAdjustment-v1": [["ADJ-DUP", "01 Jan 2027", "BLK-0012", "Opening stock", "+1 pc", "Pending"]],
      "stonexa-module-blockYard-v1": [["BLK-0012", "Black Galaxy", "10 × 6 × 5", "8 MT", "Yard A", "Available"]],
      "stonexa-inventory-movements-v1": [],
    });
    expect(() => processStockApproval(storage, "APR-1", "Approved")).toThrow(/already exists/);
    expect(JSON.parse(storage.getItem("stonexa-approvals-v1")!)[0].status).toBe("Pending");
  });
});
