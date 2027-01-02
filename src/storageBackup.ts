import { hasCorruptFinanceStorage } from "./financeStorageIntegrity";
import { hasCorruptGeneralPurchaseStorage } from "./generalPurchaseStorage";
import { validateJournalLines, type InventoryMovement, type JournalEntry } from "./erpTransactions";
import { hasDuplicateIds, isValidDateOnly, isValidStoredPurchaseTrip, isValidStoredSupplierBill, isValidStoredSupplierAdjustmentNote } from "./blockPurchaseIntegrity";
import { isValidStoredPurchaseReturn } from "./phase2Purchase";
import { isFutureDate } from "./validation";
import { masterConfig, type MasterKind } from "./data";

export type LocalBackup = {
  format: "stonexa-local-backup";
  version: 1 | 2;
  exportedAt: string;
  data: Record<string, string>;
  checksum?: string;
};

const PREFIX = "stonexa-";
const SESSION_KEY = "stonexa-session-v1";
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

const isDateOnly = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

function hasInvalidJournalRows(value: unknown): boolean {
  if (!Array.isArray(value)) return true;
  const ids = new Set<string>();
  return value.some((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return true;
    const row = item as Partial<JournalEntry>;
    if (typeof row.id !== "string" || !row.id.trim() || ids.has(row.id)
      || typeof row.sourceId !== "string" || !row.sourceId.trim()
      || typeof row.sourceModule !== "string" || !row.sourceModule.trim()
      || typeof row.type !== "string" || !row.type.trim()
      || !isDateOnly(row.date)
      || typeof row.description !== "string"
      || typeof row.createdAt !== "string" || !Number.isFinite(Date.parse(row.createdAt))
      || (row.documentNo !== undefined && typeof row.documentNo !== "string")
      || (row.reverses !== undefined && typeof row.reverses !== "string")
      || !Array.isArray(row.lines) || !validateJournalLines(row.lines).ok) return true;
    ids.add(row.id);
    return false;
  });
}

function hasInvalidInventoryRows(value: unknown): boolean {
  if (!Array.isArray(value)) return true;
  const ids = new Set<string>();
  return value.some((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return true;
    const row = item as Partial<InventoryMovement>;
    if (typeof row.id !== "string" || !row.id.trim() || ids.has(row.id)
      || typeof row.sourceId !== "string" || !row.sourceId.trim()
      || typeof row.itemId !== "string" || !row.itemId.trim()
      || !["IN", "OUT", "ADJUST"].includes(String(row.movement))
      || typeof row.quantity !== "number" || !Number.isFinite(row.quantity) || row.quantity === 0
      || (row.movement !== "ADJUST" && row.quantity < 0)
      || typeof row.unit !== "string" || !row.unit.trim()
      || typeof row.reason !== "string" || !row.reason.trim()
      || typeof row.createdAt !== "string" || !Number.isFinite(Date.parse(row.createdAt))
      || (row.from !== undefined && typeof row.from !== "string")
      || (row.to !== undefined && typeof row.to !== "string")
      || (row.reverses !== undefined && typeof row.reverses !== "string")
      || (row.documentNo !== undefined && typeof row.documentNo !== "string")) return true;
    ids.add(row.id);
    return false;
  });
}

const MASTER_KINDS: MasterKind[] = ["granite", "parties", "machines", "units", "employees", "products", "processes", "thicknesses", "costHeads", "rates"];

function isValidMasterRecords(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const records = value as Record<string, unknown>;
  return Object.entries(records).every(([kind, rows]) => {
    if (!MASTER_KINDS.includes(kind as MasterKind) || !Array.isArray(rows)) return false;
    const ids = rows.map(item => item && typeof item === "object" ? (item as Record<string, unknown>).id : undefined);
    if (ids.some(id => typeof id !== "number") || new Set(ids).size !== ids.length) return false;
    return rows.every(item => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return false;
      const row = item as Record<string, unknown>;
      return typeof row.id === "number" && Number.isSafeInteger(row.id) && row.id > 0
        && Object.entries(row).every(([key, field]) => key === "id"
          ? true
          : masterConfig[kind as MasterKind].fields.some(definition => definition.key === key)
            && (typeof field === "string" || (typeof field === "number" && Number.isFinite(field))));
    });
  });
}

function isValidBlockPurchaseDrafts(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  const purchaseIds = new Set<string>();
  const permanentBlockIds = new Set<string>();
  const paymentReferences = new Set<string>();
  const supplierInvoices = new Set<string>();
  const transporterBills = new Set<string>();
  const supplierNotes = new Set<string>();
  return value.every(candidate => {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return false;
    const row = candidate as Record<string, unknown>;
    const textFields = ["id", "date", "supplier", "granite", "location", "rate", "negotiatedBy", "paymentTerms", "loading", "transport", "notes"];
    if (!textFields.every(key => typeof row[key] === "string")
      || !isValidDateOnly(row.date as string) || isFutureDate(row.date as string)
      || !Number.isFinite(Number(row.rate)) || Number(row.rate) <= 0 || Number(row.rate) > 100000000
      || !["Draft", "Inwarded"].includes(String(row.status))
      || (row.weighmentMode !== undefined && !["individual", "truck"].includes(String(row.weighmentMode)))
      || (row.grossWeightTon !== undefined && typeof row.grossWeightTon !== "string")
      || (row.tareWeightTon !== undefined && typeof row.tareWeightTon !== "string")) return false;
    const purchaseId = (row.id as string).trim().toLocaleLowerCase();
    if (!purchaseId || purchaseIds.has(purchaseId)) return false;
    purchaseIds.add(purchaseId);

    if (row.blocks !== undefined) {
      if (!Array.isArray(row.blocks)) return false;
      const blockIds: string[] = [];
      for (const block of row.blocks) {
        if (!block || typeof block !== "object" || Array.isArray(block)) return false;
        const b = block as Record<string, unknown>;
        if (!["id", "supplierMark", "length", "width", "height", "quality", "photoName", "photoDataUrl", "notes"].every(key => typeof b[key] === "string")
          || (b.weightTon !== undefined && typeof b.weightTon !== "string")
          || (b.permanentBlockId !== undefined && typeof b.permanentBlockId !== "string")
          || (b.inwardedAt !== undefined && typeof b.inwardedAt !== "string")) return false;
        blockIds.push(b.id as string);
        if (typeof b.permanentBlockId === "string" && b.permanentBlockId.trim()) {
          const key = b.permanentBlockId.trim().toLocaleLowerCase();
          if (permanentBlockIds.has(key)) return false;
          permanentBlockIds.add(key);
        }
      }
      if (hasDuplicateIds(blockIds)) return false;
    }

    const optionalArray = (key: string, validator: (item: unknown) => boolean, identityField = "id") => {
      if (row[key] === undefined) return true;
      if (!Array.isArray(row[key])) return false;
      const items = row[key] as unknown[];
      const identities = items.map(item => item && typeof item === "object" ? (item as Record<string, unknown>)[identityField] : undefined);
      return items.every(validator) && identities.every(identity => typeof identity === "string" && identity.trim() !== "")
        && !hasDuplicateIds(identities as string[]);
    };
    if (row.supplierBill !== undefined && !isValidStoredSupplierBill(row.supplierBill)) return false;
    if (!optionalArray("supplierBills", isValidStoredSupplierBill, "invoiceNo")
      || !optionalArray("trips", isValidStoredPurchaseTrip)
      || !optionalArray("purchaseReturns", isValidStoredPurchaseReturn)
      || !optionalArray("supplierNotes", isValidStoredSupplierAdjustmentNote)) return false;

    const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/\\s+/g, " ");
    const supplierKey = normalize(row.supplier as string);
    const bills = Array.isArray(row.supplierBills) && row.supplierBills.length
      ? row.supplierBills as Array<Record<string, unknown>>
      : row.supplierBill ? [row.supplierBill as Record<string, unknown>] : [];
    for (const bill of bills) {
      const invoiceKey = `${supplierKey}::${normalize(String(bill.invoiceNo))}`;
      if (supplierInvoices.has(invoiceKey)) return false;
      supplierInvoices.add(invoiceKey);
      if (bill.freightMode === "transporter_bill" && Number(bill.freight) > 0) {
        if (typeof bill.transporterName !== "string" || !bill.transporterName.trim()
          || typeof bill.transporterBillNo !== "string" || !bill.transporterBillNo.trim()) return false;
        const transporterKey = `${normalize(bill.transporterName)}::${normalize(bill.transporterBillNo)}`;
        if (transporterBills.has(transporterKey)) return false;
        transporterBills.add(transporterKey);
      }
    }
    for (const note of (Array.isArray(row.supplierNotes) ? row.supplierNotes : []) as Array<Record<string, unknown>>) {
      const noteKey = `${supplierKey}::${String(note.kind)}::${normalize(String(note.number))}`;
      if (supplierNotes.has(noteKey)) return false;
      supplierNotes.add(noteKey);
    }

    const blocks = Array.isArray(row.blocks) ? row.blocks as Array<Record<string, unknown>> : [];
    const blocksById = new Map(blocks.map(block => [String(block.id), block]));
    const assignedBlocks = new Set<string>();
    for (const trip of (Array.isArray(row.trips) ? row.trips : []) as Array<Record<string, unknown>>) {
      for (const blockId of trip.blockIds as string[]) {
        if (!blocksById.has(blockId) || assignedBlocks.has(blockId)) return false;
        assignedBlocks.add(blockId);
      }
    }
    const returnedWeight = new Map<string, number>();
    const returnedAmount = new Map<string, number>();
    for (const ret of (Array.isArray(row.purchaseReturns) ? row.purchaseReturns : []) as Array<Record<string, unknown>>) {
      const block = blocksById.get(String(ret.blockId));
      if (!block) return false;
      const weight = Number(ret.weightTon), amount = Number(ret.amount);
      returnedWeight.set(String(ret.blockId), (returnedWeight.get(String(ret.blockId)) || 0) + weight);
      returnedAmount.set(String(ret.blockId), (returnedAmount.get(String(ret.blockId)) || 0) + amount);
    }
    for (const [blockId, totalReturned] of returnedWeight) {
      const purchasedWeight = Number(blocksById.get(blockId)?.weightTon);
      const totalReturnedAmount = returnedAmount.get(blockId) || 0;
      if (!Number.isFinite(purchasedWeight) || purchasedWeight <= 0 || totalReturned > purchasedWeight + 0.001
        || totalReturnedAmount > purchasedWeight * Number(row.rate) + 0.005) return false;
    }

    const validPayment = (item: unknown, transporter = false) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return false;
      const payment = item as Record<string, unknown>;
      return typeof payment.id === "string" && payment.id.trim() !== ""
        && isValidDateOnly(String(payment.date)) && !isFutureDate(String(payment.date))
        && typeof payment.amount === "string" && Number.isFinite(Number(payment.amount)) && Number(payment.amount) > 0
        && ["Cash", "Bank Transfer", "UPI", "Cheque", "Other"].includes(String(payment.mode))
        && typeof payment.reference === "string" && typeof payment.notes === "string"
        && typeof payment.savedAt === "string"
        && (payment.isAdvance === undefined || typeof payment.isAdvance === "boolean")
        && (payment.party === undefined || typeof payment.party === "string")
        && (payment.accountingVoucherId === undefined || typeof payment.accountingVoucherId === "string")
        && (!transporter || true);
    };
    if (!optionalArray("payments", item => validPayment(item))
      || !optionalArray("transporterPayments", item => validPayment(item, true))) return false;
    for (const payment of [...(Array.isArray(row.payments) ? row.payments : []), ...(Array.isArray(row.transporterPayments) ? row.transporterPayments : [])] as Array<Record<string, unknown>>) {
      if (typeof payment.reference !== "string" || !payment.reference.trim()) continue;
      const reference = payment.reference.trim().toLocaleLowerCase();
      if (paymentReferences.has(reference)) return false;
      paymentReferences.add(reference);
    }

    if (row.advanceAdjustments !== undefined) {
      if (!Array.isArray(row.advanceAdjustments)) return false;
      const adjustments = row.advanceAdjustments as unknown[];
      const ids = adjustments.map(item => item && typeof item === "object" ? (item as Record<string, unknown>).id : undefined);
      if (!adjustments.every(item => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return false;
        const a = item as Record<string, unknown>;
        return typeof a.id === "string" && isValidDateOnly(String(a.date)) && !isFutureDate(String(a.date))
          && typeof a.amount === "string" && Number.isFinite(Number(a.amount)) && Number(a.amount) > 0
          && typeof a.notes === "string" && typeof a.createdAt === "string"
          && (a.accountingVoucherId === undefined || typeof a.accountingVoucherId === "string")
          && (a.reversedAt === undefined || typeof a.reversedAt === "string")
          && (a.reversalNote === undefined || typeof a.reversalNote === "string");
      }) || ids.some(id => typeof id !== "string") || hasDuplicateIds(ids as string[])) return false;
    }
    if (row.documents !== undefined) {
      if (!Array.isArray(row.documents) || !row.documents.every(item => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return false;
        const doc = item as Record<string, unknown>;
        return typeof doc.id === "string" && doc.id.trim() !== ""
          && ["weighbridge", "supplier-invoice", "transport-bill", "other"].includes(String(doc.kind))
          && typeof doc.name === "string" && typeof doc.dataUrl === "string" && doc.dataUrl.startsWith("data:")
          && typeof doc.sizeKb === "number" && Number.isFinite(doc.sizeKb) && doc.sizeKb >= 0
          && typeof doc.at === "string";
      })) return false;
    }
    return true;
  });
}

function isValidBlockPurchaseCounters(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every(item => typeof item === "number" && Number.isSafeInteger(item) && item >= 0);
}

function checksumOf(value: string): string {
  // FNV-1a detects accidental corruption; it is not a cryptographic signature.
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function createLocalBackup(storage: Storage, exportedAt = new Date().toISOString()): LocalBackup {
  const data: Record<string, string> = {};
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key || !key.startsWith(PREFIX) || key === SESSION_KEY) continue;
    const value = storage.getItem(key);
    if (value !== null) data[key] = value;
  }
  const canonical = JSON.stringify(data, Object.keys(data).sort());
  return { format: "stonexa-local-backup", version: 2, exportedAt, data, checksum: checksumOf(canonical) };
}

export function restoreLocalBackup(raw: string, storage: Storage): { ok: boolean; restored: number; error?: string } {
  if (new TextEncoder().encode(raw).byteLength > MAX_BACKUP_BYTES) return { ok: false, restored: 0, error: "Backup file is larger than 20 MB." };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { ok: false, restored: 0, error: "Backup file is not valid JSON." }; }
  if (!parsed || typeof parsed !== "object") return { ok: false, restored: 0, error: "Backup structure is invalid." };
  const backup = parsed as Partial<LocalBackup>;
  if (backup.format !== "stonexa-local-backup" || ![1, 2].includes(backup.version ?? 0) || !backup.data || typeof backup.data !== "object" || Array.isArray(backup.data)) {
    return { ok: false, restored: 0, error: "This is not a supported STONEXA backup." };
  }
  const entries = Object.entries(backup.data);
  if (backup.version === 2) {
    const canonical = JSON.stringify(backup.data, Object.keys(backup.data).sort());
    if (typeof backup.checksum !== "string" || backup.checksum !== checksumOf(canonical)) return { ok: false, restored: 0, error: "Backup integrity check failed. The file may have been modified or corrupted." };
  }
  for (const [key, value] of entries) {
    if (!key.startsWith(PREFIX) || key === SESSION_KEY || typeof value !== "string") return { ok: false, restored: 0, error: "Backup contains an unsupported storage entry." };
    if (!key.endsWith(".corrupt-backup")) {
      let decoded: unknown;
      try { decoded = JSON.parse(value); } catch { return { ok: false, restored: 0, error: `Backup entry ${key} is corrupted.` }; }
      const invalidKnownRecord =
        (key === "stonexa-chart-of-accounts-v1" && hasCorruptFinanceStorage(value, "accounts")) ||
        (key === "stonexa-bank-reconciliation-v1" && hasCorruptFinanceStorage(value, "bank")) ||
        (key === "stonexa-approvals-v1" && hasCorruptFinanceStorage(value, "approvals")) ||
        (key === "stonexa-general-purchases-v1" && hasCorruptGeneralPurchaseStorage(value)) ||
        (key === "stonexa-accounting-journal-v1" && hasInvalidJournalRows(decoded)) ||
        (key === "stonexa-block-purchase-drafts-v1" && !isValidBlockPurchaseDrafts(decoded)) ||
        (key === "stonexa-master-records-v1" && !isValidMasterRecords(decoded)) ||
        (key === "stonexa-block-purchase-counters-v1" && !isValidBlockPurchaseCounters(decoded)) ||
        (key === "stonexa-inventory-movements-v1" && hasInvalidInventoryRows(decoded)) ||
        (key.startsWith("stonexa-module-") && (!Array.isArray(decoded) || decoded.some(row => !Array.isArray(row) || row.some(cell => typeof cell !== "string"))));
      if (invalidKnownRecord) return { ok: false, restored: 0, error: `Backup entry ${key} has an invalid record structure.` };
      if ((key === "stonexa-chart-of-accounts-v1" || key === "stonexa-bank-reconciliation-v1" ||
          key === "stonexa-approvals-v1" || key === "stonexa-general-purchases-v1" ||
          key === "stonexa-accounting-journal-v1" || key === "stonexa-inventory-movements-v1" ||
          key === "stonexa-block-purchase-drafts-v1" ||
          key.startsWith("stonexa-module-")) && !Array.isArray(decoded)) {
        return { ok: false, restored: 0, error: `Backup entry ${key} must contain a record list.` };
      }
    }
  }
  const previous: Array<[string, string]> = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key || !key.startsWith(PREFIX) || key === SESSION_KEY) continue;
    const value = storage.getItem(key);
    if (value !== null) previous.push([key, value]);
  }
  try {
    previous.forEach(([key]) => storage.removeItem(key));
    entries.forEach(([key, value]) => storage.setItem(key, value));
    return { ok: true, restored: entries.length };
  } catch {
    // Best-effort rollback so a quota error does not intentionally leave a partial restore.
    try {
      for (let index = storage.length - 1; index >= 0; index -= 1) {
        const key = storage.key(index);
        if (key?.startsWith(PREFIX) && key !== SESSION_KEY) storage.removeItem(key);
      }
      previous.forEach(([key, value]) => storage.setItem(key, value));
    } catch { /* storage may remain full; report the restore failure */ }
    return { ok: false, restored: 0, error: "Browser storage could not complete the restore. The previous data was restored where possible; check available storage space." };
  }
}
