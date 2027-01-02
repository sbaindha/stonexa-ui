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
    || typeof value.date !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value.date)
    || typeof value.description !== "string"
    || typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt))
    || !Array.isArray(value.lines) || value.lines.length < 2
    || (value.reverses !== undefined && (typeof value.reverses !== "string" || !value.reverses.trim()))
    || !value.lines.every(validJournalLine)) return false;
  const debit = value.lines.reduce((sum: number, line: Record<string, unknown>) => sum + (line.debit as number), 0);
  const credit = value.lines.reduce((sum: number, line: Record<string, unknown>) => sum + (line.credit as number), 0);
  return debit > 0 && Math.abs(Math.round((debit - credit) * 100) / 100) === 0;
}

export function hasCorruptFinanceStorage(raw: string | null, kind: FinanceStorageKind): boolean {
  if (raw === null) return false;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return true; }
  if (!Array.isArray(value)) return true;
  if (kind === "journal") return value.some(row => !validJournalEntry(row));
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
      typeof row.date !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(row.date) ||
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
