export function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function hasDuplicateIds(values: string[]): boolean {
  const normalized = values.map(value => value.trim().toLocaleLowerCase());
  return normalized.some((value, index) => !value || normalized.indexOf(value) !== index);
}

export function hasDuplicateInvoice(
  rows: Array<{ id: string; supplier: string; invoiceNo?: string }>,
  currentId: string,
  supplier: string,
  invoiceNo: string,
): boolean {
  const supplierKey = supplier.trim().toLocaleLowerCase();
  const invoiceKey = invoiceNo.trim().toLocaleLowerCase();
  return rows.some(row => row.id !== currentId
    && row.supplier.trim().toLocaleLowerCase() === supplierKey
    && (row.invoiceNo || "").trim().toLocaleLowerCase() === invoiceKey);
}

export function hasDuplicatePermanentBlockIds(values: string[]): boolean {
  return hasDuplicateIds(values.filter(Boolean));
}

/** Prevent a revised supplier bill from making already-recorded payments exceed the payable total. */
export function isBillTotalSufficientForPayments(landedTotal: number, paidTotal: number, roundingTolerance = 0.005): boolean {
  return Number.isFinite(landedTotal) && Number.isFinite(paidTotal)
    && landedTotal >= 0 && paidTotal >= 0 && landedTotal + roundingTolerance >= paidTotal;
}

export function hasDuplicateTransporterBill(
  rows: { id: string; transporterName?: string; transporterBillNo?: string }[],
  currentId: string,
  transporterName: string,
  billNo: string,
): boolean {
  const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
  const transporter = normalize(transporterName);
  const number = normalize(billNo);
  if (!transporter || !number) return false;
  return rows.some(row => row.id !== currentId && normalize(row.transporterName || "") === transporter && normalize(row.transporterBillNo || "") === number);
}
