import { hasCorruptFinanceStorage } from "./financeStorageIntegrity";
import { hasCorruptGeneralPurchaseStorage } from "./generalPurchaseStorage";
import { validateJournalLines, type InventoryMovement, type JournalEntry } from "./erpTransactions";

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
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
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
        (key === "stonexa-inventory-movements-v1" && hasInvalidInventoryRows(decoded)) ||
        (key.startsWith("stonexa-module-") && (!Array.isArray(decoded) || decoded.some(row => !Array.isArray(row) || row.some(cell => typeof cell !== "string"))));
      if (invalidKnownRecord) return { ok: false, restored: 0, error: `Backup entry ${key} has an invalid record structure.` };
      if ((key === "stonexa-chart-of-accounts-v1" || key === "stonexa-bank-reconciliation-v1" ||
          key === "stonexa-approvals-v1" || key === "stonexa-general-purchases-v1" ||
          key === "stonexa-accounting-journal-v1" || key === "stonexa-inventory-movements-v1" ||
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
