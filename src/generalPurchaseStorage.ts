export function isValidGeneralPurchaseRecord(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && row.id.trim().length > 0
    && typeof row.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.date)
    && typeof row.supplier === "string"
    && typeof row.billNo === "string"
    && typeof row.category === "string"
    && typeof row.item === "string"
    && typeof row.unit === "string"
    && typeof row.quantity === "number" && Number.isFinite(row.quantity)
    && typeof row.rate === "number" && Number.isFinite(row.rate)
    && typeof row.total === "number" && Number.isFinite(row.total)
    && (row.gstAmount === undefined || (typeof row.gstAmount === "number" && Number.isFinite(row.gstAmount)))
    && (row.gstRate === undefined || (typeof row.gstRate === "number" && Number.isFinite(row.gstRate)))
    && (row.gstMode === undefined || row.gstMode === "rate" || row.gstMode === "manual");
}

/** Detects malformed rows before the UI's mount effect can overwrite the original storage value. */
export function hasCorruptGeneralPurchaseStorage(raw: string | null): boolean {
  if (raw === null) return false;
  try {
    const rows: unknown = JSON.parse(raw);
    return !Array.isArray(rows) || rows.some(row => !isValidGeneralPurchaseRecord(row));
  } catch {
    return true;
  }
}
