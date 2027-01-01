import { createInventoryMovementEntry, commitStorageTransaction, readInventoryMovements, createJournalEntry, postJournalEntriesWithChanges } from "./erpTransactions";
import type { Approval } from "./data";

const APPROVAL_KEY = "stonexa-approvals-v1";
const MOVEMENT_KEY = "stonexa-inventory-movements-v1";
const movementId = () => `STK-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const readRows = (storage: Storage, key: string, fallback: string[][]): string[][] => {
  const raw = storage.getItem(key);
  if (raw === null) return fallback.map(row => [...row]);
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error(`Invalid stock data in ${key}.`);
  return parsed as string[][];
};

/** Applies stock approval and all related stock/location/audit rows in one rollback-protected local transaction. */
export function processStockApproval(storage: Storage, approvalId: string, status: "Approved" | "Rejected", approvedBy = "Owner"): void {
  const approvals = JSON.parse(storage.getItem(APPROVAL_KEY) ?? "[]") as Approval[];
  const approval = approvals.find(row => row.id === approvalId);
  if (!approval || approval.status !== "Pending") throw new Error("This approval is no longer pending.");
  if (!approval.payload || approval.payload.page === "production") throw new Error("This approval does not contain a stock transfer or adjustment payload.");
  if (status === "Rejected") {
    const key = approval.payload.page === "stockTransfer" ? "stonexa-module-stockTransfer-v1" : "stonexa-module-stockAdjustment-v1";
    const rows = readRows(storage, key, []);
    const index = rows.findIndex(item => item[0] === approval.entity);
    if (index < 0) throw new Error("Stock approval register row was not found.");
    rows[index] = [...rows[index]];
    if (approval.payload.page === "stockTransfer") { rows[index][6] = "Rejected"; rows[index][7] = `Rejected by ${approvedBy}`; }
    else rows[index][5] = "Rejected";
    commitStorageTransaction(storage, { [key]: JSON.stringify(rows), [APPROVAL_KEY]: JSON.stringify(approvals.map(row => row.id === approvalId ? { ...row, status } : row)) }, "stock.approval.reject", approval.entity);
    return;
  }
  const { page, row } = approval.payload;
  const itemId = page === "stockTransfer" ? (row[1] ?? "").trim() : (row[2] ?? "").trim();
  if (!itemId) throw new Error("Stock item ID is missing.");
  const movements = readInventoryMovements(storage);
  if (movements.some(move => move.sourceId === approval.entity && move.itemId === itemId)) throw new Error("This stock approval has already created a movement.");
  const changes: Record<string, string> = {};
  let from: string;
  let to = "";
  let movement: "IN" | "OUT" | "ADJUST" = "ADJUST";
  let reason: string;
  let adjustmentCost = 0;
  if (page === "stockTransfer") {
    from = (row[2] ?? "").trim(); to = (row[3] ?? "").trim();
    if (!from || !to || from === to) throw new Error("Transfer requires different From and To locations.");
    const blockKey = "stonexa-module-blockYard-v1";
    const slabKey = "stonexa-module-slabInventory-v1";
    const blockRows = readRows(storage, blockKey, []);
    const slabRows = readRows(storage, slabKey, []);
    const blockIndex = blockRows.findIndex(item => item[0] === itemId);
    const slabIndex = slabRows.findIndex(item => item[0] === itemId);
    if (blockIndex >= 0) {
      if ((blockRows[blockIndex][4] ?? "").trim() !== from) throw new Error(`Current block location does not match From location (${blockRows[blockIndex][4] ?? "blank"}).`);
      blockRows[blockIndex] = [...blockRows[blockIndex]]; blockRows[blockIndex][4] = to;
      changes[blockKey] = JSON.stringify(blockRows);
    } else if (slabIndex >= 0) {
      if ((slabRows[slabIndex][10] ?? "").trim() !== from) throw new Error(`Current slab location does not match From location (${slabRows[slabIndex][10] ?? "blank"}).`);
      slabRows[slabIndex] = [...slabRows[slabIndex]]; slabRows[slabIndex][10] = to;
      const finish = (slabRows[slabIndex][2] ?? "").split(" · ")[0]; slabRows[slabIndex][2] = finish ? `${finish} · ${to}` : to;
      changes[slabKey] = JSON.stringify(slabRows);
    } else throw new Error(`Item ${itemId} was not found in Block Yard or Slab Inventory.`);
    const transferKey = "stonexa-module-stockTransfer-v1";
    const transferRows = readRows(storage, transferKey, []);
    const transferIndex = transferRows.findIndex(item => item[0] === approval.entity);
    if (transferIndex < 0) throw new Error("Transfer register row was not found.");
    if (transferRows[transferIndex].slice(0, 6).some((value, index) => value !== row[index])) throw new Error("Transfer register was changed after approval was requested. Create a new transfer request.");
    transferRows[transferIndex] = [...transferRows[transferIndex]]; transferRows[transferIndex][6] = "Approved"; transferRows[transferIndex][7] = `Approved by ${approvedBy}`;
    changes[transferKey] = JSON.stringify(transferRows);
    reason = `Approved stock transfer ${from} → ${to}`;
  } else {
    const delta = Number((row[4] ?? "").replace(/[^0-9.+-]/g, ""));
    const blockKey = "stonexa-module-blockYard-v1"; const slabKey = "stonexa-module-slabInventory-v1";
    const blockRows = readRows(storage, blockKey, []); const slabRows = readRows(storage, slabKey, []);
    const bi = blockRows.findIndex(item => item[0] === itemId); const si = slabRows.findIndex(item => item[0] === itemId);
    if (delta === -1) {
      if (si >= 0) { slabRows[si] = [...slabRows[si]]; adjustmentCost = Number((slabRows[si][11] ?? "").replace(/[^0-9.]/g, "")); slabRows[si][5] = "Written Off"; from = slabRows[si][10] || "Unspecified"; changes[slabKey] = JSON.stringify(slabRows); }
      else if (bi >= 0) { blockRows[bi] = [...blockRows[bi]]; adjustmentCost = Number((blockRows[bi][7] ?? "").replace(/[^0-9.]/g, "")); blockRows[bi][5] = "Written Off"; from = blockRows[bi][4] || "Unspecified"; changes[blockKey] = JSON.stringify(blockRows); }
      else throw new Error("Item " + itemId + " was not found in Block Yard or Slab Inventory.");
      if (!Number.isFinite(adjustmentCost) || adjustmentCost <= 0) throw new Error("A stock write-off requires a positive recorded item cost before approval.");
      movement = "OUT"; reason = "Approved stock write-off: " + (row[3] ?? "Adjustment");
    } else if (delta === 1) {
      if (bi >= 0 || si >= 0) throw new Error("Positive adjustment item ID already exists in inventory.");
      const type = (row[6] ?? "").trim(); const granite = (row[7] ?? "").trim(); const dimensions = (row[8] ?? "").trim();
      const location = (row[10] ?? "").trim(); const cost = Number((row[11] ?? "").replace(/[^0-9.]/g, ""));
      if (!granite || !dimensions || !location || !Number.isFinite(cost) || cost <= 0) throw new Error("New inventory item requires granite, dimensions, location and a positive cost.");
      adjustmentCost = cost;
      if (type === "Block") {
        const weight = (row[12] ?? "").trim();
        if (!(Number(weight.replace(/[^0-9.]/g, "")) > 0)) throw new Error("A new block requires a positive weight.");
        blockRows.push([itemId, granite, dimensions, weight, location, "Pending Inspection", "Stock Adjustment", row[11]]);
        changes[blockKey] = JSON.stringify(blockRows);
      } else if (type === "Slab") {
        const thickness = (row[9] ?? "").trim(); const finish = (row[13] ?? "").trim();
        if (!(Number(thickness.replace(/[^0-9.]/g, "")) > 0) || !finish) throw new Error("A new slab requires positive thickness and finish.");
        const grade = (row[14] ?? "").trim(); const sourceBlock = (row[15] ?? "").trim();
        slabRows.push([itemId, granite, finish + " · " + location, dimensions, thickness, "QC Pending", sourceBlock, "", "Manual", grade, location, row[11], "", "", ""]);
        changes[slabKey] = JSON.stringify(slabRows);
      } else throw new Error("New inventory item type must be Slab or Block.");
      from = "Stock Adjustment"; to = location; movement = "IN"; reason = "Approved positive stock adjustment: " + (row[3] ?? "Opening stock");
    } else throw new Error("Only a one-piece write-off or one fully identified new inventory item can be approved.");
    const adjustmentKey = "stonexa-module-stockAdjustment-v1";
    const adjustmentRows = readRows(storage, adjustmentKey, []);
    const ai = adjustmentRows.findIndex(item => item[0] === approval.entity);
    if (ai < 0) throw new Error("Adjustment register row was not found.");
    if (adjustmentRows[ai].slice(0, 5).some((value, index) => value !== row[index])) throw new Error("Adjustment register was changed after approval was requested. Create a new adjustment request.");
    adjustmentRows[ai] = [...adjustmentRows[ai]]; adjustmentRows[ai][5] = "Approved";
    changes[adjustmentKey] = JSON.stringify(adjustmentRows);
  }
  const entry = createInventoryMovementEntry({ sourceId: approval.entity, itemId, movement, quantity: 1, unit: "pc", from, to, reason });
  changes[MOVEMENT_KEY] = JSON.stringify([...movements, entry]);
  const stockMovementKey = "stonexa-module-stockMovements-v1";
  const stockRows = readRows(storage, stockMovementKey, []);
  stockRows.push([movementId(), new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }), itemId, from || "—", to || (page === "stockAdjustment" ? "Write-off" : "—"), "1 pc", approval.entity]);
  changes[stockMovementKey] = JSON.stringify(stockRows);
  changes[APPROVAL_KEY] = JSON.stringify(approvals.map(item => item.id === approvalId ? { ...item, status } : item));
  if (page === "stockAdjustment") {
    const positive = movement === "IN";
    const journal = createJournalEntry({
      sourceId: approval.entity + ":STOCK-ADJUSTMENT", sourceModule: "inventory", type: "STOCK_ADJUSTMENT",
      date: new Date().toISOString().slice(0, 10),
      description: reason,
      lines: positive
        ? [{ account: "Inventory", debit: adjustmentCost, credit: 0 }, { account: "Stock Adjustment Gain", debit: 0, credit: adjustmentCost }]
        : [{ account: "Inventory Write-off Expense", debit: adjustmentCost, credit: 0 }, { account: "Inventory", debit: 0, credit: adjustmentCost }],
    });
    postJournalEntriesWithChanges(storage, [journal], changes, "stock.adjustment.approve.with-accounting", approval.entity);
  } else {
    commitStorageTransaction(storage, changes, "stock.transfer.approve", approval.entity);
  }
}
