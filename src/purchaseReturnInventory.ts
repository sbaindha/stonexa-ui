import { createInventoryMovementEntry, reverseInventoryMovementEntry, type InventoryMovement } from "./erpTransactions";
import type { PurchaseReturn } from "./phase2Purchase";

type ReturnIdentity = Pick<PurchaseReturn, "id" | "blockId" | "weightTon"> & Partial<Pick<PurchaseReturn, "inventoryMovementId">>;

const delta = (movement: InventoryMovement) => movement.movement === "IN"
  ? movement.quantity
  : movement.movement === "OUT" ? -movement.quantity : movement.quantity;

/**
 * Plans append-only stock movements for purchase returns, including edits and removals.
 * A return can never send a block below zero on-hand TON; changing a posted return
 * first reverses its old OUT movement, then checks and posts the replacement.
 */
export function planPurchaseReturnInventoryMovements<T extends ReturnIdentity>(
  currentMovements: InventoryMovement[],
  purchaseId: string,
  oldReturns: T[],
  nextReturns: T[],
  blockByDraftId: Map<string, string>,
): { movements: InventoryMovement[]; returns: T[] } {
  const movements = [...currentMovements];
  const movementIds = new Set<string>();
  for (const movement of movements) {
    if (!movement || typeof movement.id !== "string" || !movement.id.trim()
      || movementIds.has(movement.id)
      || typeof movement.sourceId !== "string" || !movement.sourceId.trim()
      || typeof movement.itemId !== "string" || !movement.itemId.trim()) {
      throw new Error("Inventory movement ledger contains a missing or duplicate movement identity; resolve it before editing purchase returns.");
    }
    movementIds.add(movement.id);
  }
  const oldReturnIds = new Set<string>();
  for (const ret of oldReturns) {
    if (!ret || typeof ret.id !== "string" || !ret.id.trim() || oldReturnIds.has(ret.id)) {
      throw new Error("Existing purchase returns contain a missing or duplicate return ID.");
    }
    oldReturnIds.add(ret.id);
  }
  const nextReturnIds = new Set<string>();
  for (const ret of nextReturns) {
    if (!ret || typeof ret.id !== "string" || !ret.id.trim() || nextReturnIds.has(ret.id)) {
      throw new Error("Purchase returns contain a missing or duplicate return ID.");
    }
    nextReturnIds.add(ret.id);
  }
  const balances = new Map<string, number>();
  for (const movement of movements) balances.set(movement.itemId, (balances.get(movement.itemId) || 0) + delta(movement));
  const apply = (movement: InventoryMovement) => balances.set(movement.itemId, (balances.get(movement.itemId) || 0) + delta(movement));
  function isEffectivelyReversed(movement: InventoryMovement, path = new Set<string>()): boolean {
    if (path.has(movement.id)) throw new Error("An inventory movement reversal chain is corrupted; resolve it before editing purchase returns.");
    const nextPath = new Set(path);
    nextPath.add(movement.id);
    return movements
      .filter(row => row.reverses === movement.id)
      .some(reversal => !isEffectivelyReversed(reversal, nextPath));
  }
  const originalFor = (ret: ReturnIdentity, itemId: string) => {
    if (ret.inventoryMovementId) {
      const matches = movements.filter(row => row.id === ret.inventoryMovementId);
      if (matches.length !== 1) throw new Error("Purchase return must reference exactly one stored inventory movement.");
      return matches[0];
    }
    const matches = movements.filter(row => row.sourceId === `${purchaseId}:PURCHASE-RETURN:${ret.id}` && row.itemId === itemId && row.movement === "OUT");
    if (matches.length > 1) throw new Error("Purchase return matches multiple original inventory movements.");
    return matches[0];
  };
  const reverse = (original: InventoryMovement) => {
    if (isEffectivelyReversed(original)) return;
    const reversal = reverseInventoryMovementEntry(original);
    movements.push(reversal);
    apply(reversal);
  };
  const nextIds = new Set(nextReturns.map(ret => ret.id));
  for (const oldReturn of oldReturns) {
    if (nextIds.has(oldReturn.id)) continue;
    const itemId = blockByDraftId.get(oldReturn.blockId);
    if (!itemId) continue;
    const original = originalFor(oldReturn, itemId);
    if (original && original.movement !== "OUT") throw new Error("Purchase return reference is not an OUT movement.");
    if (original) reverse(original);
  }

  const savedReturns = nextReturns.map((ret, index) => {
    if (!ret.id || !ret.blockId) throw new Error("Purchase return requires an ID and block.");
    const itemId = blockByDraftId.get(ret.blockId);
    const quantity = Number(ret.weightTon);
    if (!itemId || !Number.isFinite(quantity) || quantity <= 0) throw new Error("Invalid block or weight for purchase return inventory movement.");
    const previous = oldReturns.find(item => item.id === ret.id);
    const previousItemId = previous ? blockByDraftId.get(previous.blockId) : undefined;
    const previousOriginal = previous ? originalFor(previous, previousItemId || itemId) : undefined;
    const original = ret.inventoryMovementId ? originalFor(ret, itemId) : previousOriginal || originalFor(ret, itemId);
    if (original && original.movement !== "OUT") throw new Error("Purchase return inventory reference is not an OUT movement.");
    if (original && !isEffectivelyReversed(original) && original.itemId === itemId && Math.abs(original.quantity - quantity) < 0.000001) {
      return { ...ret, inventoryMovementId: original.id };
    }
    if (original) reverse(original);

    const available = balances.get(itemId) || 0;
    if (quantity > available + 0.000001) {
      throw new Error(`Purchase return exceeds available stock for ${itemId}. Available: ${Math.max(0, available).toFixed(3)} TON; requested: ${quantity.toFixed(3)} TON.`);
    }
    const baseSourceId = `${purchaseId}:PURCHASE-RETURN:${ret.id}`;
    const sourceId = movements.some(row => row.sourceId === baseSourceId && row.itemId === itemId && row.movement === "OUT")
      ? `${baseSourceId}:REVISION:${Date.now()}:${movements.length}:${index}`
      : baseSourceId;
    const movement = createInventoryMovementEntry({
      sourceId, itemId, movement: "OUT", quantity, unit: "TON",
      from: "Yard A · Bay 01", reason: "Purchase return " + ret.id,
    });
    movements.push(movement);
    apply(movement);
    return { ...ret, inventoryMovementId: movement.id };
  });
  return { movements, returns: savedReturns };
}
