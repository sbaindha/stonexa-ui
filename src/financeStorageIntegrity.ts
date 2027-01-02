export type FinanceStorageKind = "accounts" | "bank" | "approvals";

const groups = new Set(["Asset", "Liability", "Equity", "Income", "Expense"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function hasCorruptFinanceStorage(raw: string | null, kind: FinanceStorageKind): boolean {
  if (raw === null) return false;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return true; }
  if (!Array.isArray(value)) return true;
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
