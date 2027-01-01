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

    const positive = memoryStorage({ "stonexa-approvals-v1": approval("stockAdjustment", ["ADJ-POS", "01 Jan 2027", "SLB-NEW", "Count correction", "+1 pc", "Pending"]) });
    expect(() => processStockApproval(positive, "APR-1", "Approved")).toThrow(/Positive stock must be created/);
  });
});
