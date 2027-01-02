import { hasCorruptFinanceStorage } from "./financeStorageIntegrity";
import { hasCorruptGeneralPurchaseStorage } from "./generalPurchaseStorage";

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
        (key === "stonexa-general-purchases-v1" && hasCorruptGeneralPurchaseStorage(value));
      if (invalidKnownRecord) return { ok: false, restored: 0, error: `Backup entry ${key} has an invalid record structure.` };
      if ((key === "stonexa-chart-of-accounts-v1" || key === "stonexa-bank-reconciliation-v1" ||
          key === "stonexa-approvals-v1" || key === "stonexa-general-purchases-v1") && !Array.isArray(decoded)) {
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
