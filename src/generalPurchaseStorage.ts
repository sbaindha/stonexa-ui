const todayLocal = () => { const date = new Date(); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 10); };
export function isValidGeneralPurchaseDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value <= todayLocal();
}

export function isValidGeneralPurchaseRecord(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && row.id.trim().length > 0
    && isValidGeneralPurchaseDate(row.date)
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


/** Prevents duplicate supplier invoice references while allowing the same number for another supplier. */
export function hasDuplicateGeneralPurchaseBill(
  records: Array<{ id: string; supplier: string; billNo: string }>,
  supplier: string,
  billNo: string,
  excludeId = "",
): boolean {
  const normalizedSupplier = supplier.trim().toLocaleLowerCase().replace(/\\s+/g, " ");
  const normalizedBillNo = billNo.trim().toLocaleLowerCase();
  if (!normalizedSupplier || !normalizedBillNo) return false;
  return records.some(row =>
    row.id !== excludeId &&
    row.supplier.trim().toLocaleLowerCase().replace(/\\s+/g, " ") === normalizedSupplier &&
    row.billNo.trim().toLocaleLowerCase() === normalizedBillNo
  );
}
