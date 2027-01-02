import { describe, expect, it } from "vitest";
import { createInventoryMovementEntry } from "./erpTransactions";
import { planPurchaseReturnInventoryMovements } from "./purchaseReturnInventory";

const move = (sourceId: string, itemId: string, movement: "IN" | "OUT", quantity: number) =>
  createInventoryMovementEntry({ sourceId, itemId, movement, quantity, unit: "TON", reason: sourceId }, "2027-01-01T00:00:00.000Z");
const balance = (rows: ReturnType<typeof move>[], itemId: string) => rows.reduce((sum, row) => sum + (row.itemId !== itemId ? 0 : row.movement === "IN" ? row.quantity : row.movement === "OUT" ? -row.quantity : row.quantity), 0);
const blockMap = new Map([["TEMP-1", "BLK-1"]]);

describe("purchase return inventory safety", () => {
  it("rejects duplicate inventory movement IDs before planning a purchase return", () => {
    const inward = move("IN-1", "BLK-1", "IN", 5);
    const duplicate = { ...move("OUT-1", "BLK-1", "OUT", 1), id: inward.id };
    expect(() => planPurchaseReturnInventoryMovements([inward, duplicate], "BP-1", [], [
      { id: "RET-1", blockId: "TEMP-1", weightTon: "1" },
    ], blockMap)).toThrow(/duplicate movement identity/i);
  });

  it("rejects ambiguous movement references and duplicate return IDs", () => {
    const inward = move("IN-1", "BLK-1", "IN", 5);
    const oldOut = move("BP-1:PURCHASE-RETURN:RET-1", "BLK-1", "OUT", 1);
    const duplicate = { ...move("BP-1:PURCHASE-RETURN:RET-1", "BLK-1", "OUT", 1), id: "OUT-DUP" };
    const ret = { id: "RET-1", blockId: "TEMP-1", weightTon: "1" };
    expect(() => planPurchaseReturnInventoryMovements([inward, oldOut, duplicate], "BP-1", [], [ret], blockMap)).toThrow(/multiple original inventory movements/i);
    expect(() => planPurchaseReturnInventoryMovements([inward, oldOut], "BP-1", [], [ret, ret], blockMap)).toThrow(/duplicate return ID/i);
    expect(() => planPurchaseReturnInventoryMovements([inward, oldOut], "BP-1", [ret, ret], [], blockMap)).toThrow(/duplicate return ID/i);
  });

  it("blocks a return that exceeds current on-hand block stock", () => {
    const current = [move("IN-1", "BLK-1", "IN", 10), move("PROD-1", "BLK-1", "OUT", 9)];
    expect(() => planPurchaseReturnInventoryMovements(current, "BP-1", [], [
      { id: "RET-1", blockId: "TEMP-1", weightTon: "2" },
    ], blockMap)).toThrow(/exceeds available stock/i);
  });

  it("reverses the previous return and reposts an edited weight against remaining stock", () => {
    const inward = move("IN-1", "BLK-1", "IN", 10);
    const production = move("PROD-1", "BLK-1", "OUT", 7);
    const oldOut = move("BP-1:PURCHASE-RETURN:RET-1", "BLK-1", "OUT", 2);
    const oldReturn = { id: "RET-1", blockId: "TEMP-1", weightTon: "2", inventoryMovementId: oldOut.id };
    const nextReturn = { ...oldReturn, weightTon: "3" };
    const result = planPurchaseReturnInventoryMovements([inward, production, oldOut], "BP-1", [oldReturn], [nextReturn], blockMap);
    expect(result.movements.filter(row => row.reverses === oldOut.id)).toHaveLength(1);
    expect(result.returns[0].inventoryMovementId).not.toBe(oldOut.id);
    expect(balance(result.movements, "BLK-1")).toBeCloseTo(0);
  });

  it("does not duplicate an unchanged return movement", () => {
    const inward = move("IN-1", "BLK-1", "IN", 5);
    const oldOut = move("BP-1:PURCHASE-RETURN:RET-1", "BLK-1", "OUT", 2);
    const ret = { id: "RET-1", blockId: "TEMP-1", weightTon: "2", inventoryMovementId: oldOut.id };
    const result = planPurchaseReturnInventoryMovements([inward, oldOut], "BP-1", [ret], [ret], blockMap);
    expect(result.movements).toHaveLength(2);
    expect(result.returns[0].inventoryMovementId).toBe(oldOut.id);
  });

  it("restores stock when a posted purchase return is removed", () => {
    const inward = move("IN-1", "BLK-1", "IN", 5);
    const oldOut = move("BP-1:PURCHASE-RETURN:RET-1", "BLK-1", "OUT", 2);
    const ret = { id: "RET-1", blockId: "TEMP-1", weightTon: "2", inventoryMovementId: oldOut.id };
    const result = planPurchaseReturnInventoryMovements([inward, oldOut], "BP-1", [ret], [], blockMap);
    expect(result.movements.some(row => row.reverses === oldOut.id)).toBe(true);
    expect(balance(result.movements, "BLK-1")).toBe(5);
  });

  it("reverses a legacy return movement when its block is changed", () => {
    const oldBlockIn = move("IN-OLD", "BLK-1", "IN", 5);
    const newBlockIn = move("IN-NEW", "BLK-2", "IN", 4);
    const oldOut = move("BP-1:PURCHASE-RETURN:RET-1", "BLK-1", "OUT", 2);
    const oldReturn = { id: "RET-1", blockId: "TEMP-1", weightTon: "2" };
    const changedReturn = { ...oldReturn, blockId: "TEMP-2", weightTon: "1" };
    const result = planPurchaseReturnInventoryMovements(
      [oldBlockIn, newBlockIn, oldOut], "BP-1", [oldReturn], [changedReturn],
      new Map([["TEMP-1", "BLK-1"], ["TEMP-2", "BLK-2"]]),
    );
    expect(result.movements.some(row => row.reverses === oldOut.id)).toBe(true);
    expect(balance(result.movements, "BLK-1")).toBe(5);
    expect(balance(result.movements, "BLK-2")).toBe(3);
  });

  it("checks cumulative stock when multiple new returns target the same block", () => {
    const current = [move("IN-1", "BLK-1", "IN", 1)];
    expect(() => planPurchaseReturnInventoryMovements(current, "BP-1", [], [
      { id: "RET-1", blockId: "TEMP-1", weightTon: "0.6" },
      { id: "RET-2", blockId: "TEMP-1", weightTon: "0.6" },
    ], blockMap)).toThrow(/exceeds available stock/i);
  });
  it("treats a reversal-of-reversal as an active original return without duplicating it", () => {
    const inward = move("IN-1", "BLK-1", "IN", 5);
    const oldOut = move("BP-1:PURCHASE-RETURN:RET-1", "BLK-1", "OUT", 2);
    const reversal = { ...move("REV-1", "BLK-1", "IN", 2), reverses: oldOut.id };
    const reapply = { ...move("REV-2", "BLK-1", "OUT", 2), reverses: reversal.id };
    const ret = { id: "RET-1", blockId: "TEMP-1", weightTon: "2", inventoryMovementId: oldOut.id };
    const result = planPurchaseReturnInventoryMovements([inward, oldOut, reversal, reapply], "BP-1", [ret], [ret], blockMap);
    expect(result.movements).toHaveLength(4);
    expect(result.returns[0].inventoryMovementId).toBe(oldOut.id);
    expect(balance(result.movements, "BLK-1")).toBe(3);
  });

  it("can edit a return whose original movement was restored by a reversal-of-reversal", () => {
    const inward = move("IN-1", "BLK-1", "IN", 5);
    const oldOut = move("BP-1:PURCHASE-RETURN:RET-1", "BLK-1", "OUT", 2);
    const reversal = { ...move("REV-1", "BLK-1", "IN", 2), reverses: oldOut.id };
    const reapply = { ...move("REV-2", "BLK-1", "OUT", 2), reverses: reversal.id };
    const ret = { id: "RET-1", blockId: "TEMP-1", weightTon: "2", inventoryMovementId: oldOut.id };
    const result = planPurchaseReturnInventoryMovements([inward, oldOut, reversal, reapply], "BP-1", [ret], [{ ...ret, weightTon: "3" }], blockMap);
    expect(result.movements.filter(row => row.reverses === oldOut.id)).toHaveLength(2);
    expect(result.returns[0].inventoryMovementId).not.toBe(oldOut.id);
    expect(balance(result.movements, "BLK-1")).toBe(2);
  });

});
