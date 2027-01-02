export type FinanceStorageKind = "accounts" | "bank" | "approvals" | "journal";

const groups = new Set(["Asset", "Liability", "Equity", "Income", "Expense"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validJournalLine(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return typeof value.account === "string" && !!value.account.trim()
    && typeof value.debit === "number" && Number.isFinite(value.debit) && value.debit >= 0
    && typeof value.credit === "number" && Number.isFinite(value.credit) && value.credit >= 0
    && !(value.debit > 0 && value.credit > 0);
}

function validJournalEntry(value: unknown): boolean {
  if (!isRecord(value)
    || typeof value.id !== "string" || !value.id.trim()
    || typeof value.sourceId !== "string" || !value.sourceId.trim()
    || typeof value.sourceModule !== "string" || !value.sourceModule.trim()
    || typeof value.type !== "string" || !value.type.trim()
    || typeof value.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)
    || typeof value.description !== "string"
    || typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt))
    || !Array.isArray(value.lines) || value.lines.length < 2
    || (value.reverses !== undefined && (typeof value.reverses !== "string" || !value.reverses.trim()))
    || !value.lines.every(validJournalLine)) return false;
  let debit = 0;
  let credit = 0;
  for (const line of value.lines) {
    if (!isRecord(line)) return false;
    debit += line.debit as number;
    credit += line.credit as number;
  }
  return debit > 0 && Math.abs(Math.round((debit - credit) * 100) / 100) === 0;
}

function hasCorruptJournalLedger(value: unknown[]): boolean {
  if (value.some(row => !validJournalEntry(row))) return true;
  const ids = new Set<string>();
  const byId = new Map<string, Record<string, unknown>>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.id !== "string") return true;
    if (ids.has(entry.id)) return true;
    ids.add(entry.id);
    byId.set(entry.id, entry);
  }
  for (const entry of value) {
    if (!isRecord(entry) || entry.reverses === undefined) continue;
    if (typeof entry.reverses !== "string" || !byId.has(entry.reverses) || entry.reverses === entry.id) return true;
  }

  // Each journal row has at most one parent (the entry it reverses).
  // Walk parent links once per row: O(n) time and no recursive stack growth.
  const state = new Map<string, 0 | 1 | 2>();
  for (const startId of ids) {
    if (state.get(startId) === 2) continue;
    const path: string[] = [];
    let currentId: string | undefined = startId;
    while (currentId !== undefined && state.get(currentId) !== 2) {
      if (state.get(currentId) === 1) return true;
      state.set(currentId, 1);
      path.push(currentId);
      const current = byId.get(currentId);
      currentId = typeof current?.reverses === "string" ? current.reverses : undefined;
    }
    for (const id of path) state.set(id, 2);
  }
  return false;
}

export function hasCorruptFinanceStorage(raw: string | null, kind: FinanceStorageKind): boolean {
  if (raw === null) return false;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return true; }
  if (!Array.isArray(value)) return true;
  if (kind === "journal") return hasCorruptJournalLedger(value);
  if (kind === "accounts") {
    return value.some(row => !isRecord(row) ||
      typeof row.code !== "string" || !row.code.trim() ||
      typeof row.name !== "string" || !row.name.trim() ||
      typeof row.group !== "string" || !groups.has(row.group) ||
      typeof row.opening !== "number" || !Number.isFinite(row.opening) ||
      typeof row.active !== "boolean");
  }
  if (kind === "bank") {
    return value.some(row => !isRecord(row) ||
      typeof row.id !== "string" || !row.id.trim() ||
      typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
      typeof row.description !== "string" ||
      typeof row.amount !== "number" || !Number.isFinite(row.amount) || row.amount === 0 ||
      typeof row.reference !== "string" ||
      typeof row.matched !== "string");
  }
  return value.some(row => !isRecord(row) ||
    typeof row.id !== "string" || !row.id.trim() ||
    typeof row.type !== "string" ||
    typeof row.entity !== "string" ||
    typeof row.detail !== "string" ||
    typeof row.status !== "string" ||
    typeof row.at !== "string" || !Number.isFinite(Date.parse(row.at)));
}
