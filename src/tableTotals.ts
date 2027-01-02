const NUMERIC_COLUMN = /₹|AMOUNT|\bTOTAL\b|\bQTY\b|QUANTITY|WEIGHT|VOLUME|SQ\.?FT|\bAREA\b|DEBIT|CREDIT|BALANCE|FREIGHT|ROYALTY|COST|PRICE|\bRATE\b|REVENUE|PROFIT|EARNINGS|DEDUCTIONS|NET PAY|TAXABLE VALUE|THICKNESS|BLADES/i;

/** Only columns listed here are totalled: a new column gets no total until it is added on purpose. */
const SUMMABLE = new Set([
  "QUANTITY", "QTY", "ORDER QTY", "PLANNED QTY", "EXPECTED QTY", "QTY CHANGE", "ACTUAL BLADES",
  "AMOUNT", "AMOUNT (₹)", "TAXABLE AMOUNT (₹)", "GST AMOUNT (₹)", "GST (₹)", "TAXABLE VALUE",
  "WEIGHT", "WEIGHT (KG)", "VOLUME (CFT)", "AREA (SQ.FT)",
  "DEBIT (₹)", "CREDIT (₹)", "EARNINGS", "DEDUCTIONS", "NET PAY",
  "LABOUR COST (₹)", "MACHINE COST (₹)", "BLOCK COST (₹)", "CUTTING (₹)", "POLISHING (₹)", "REVENUE (₹)", "PROFIT (₹)",
  "PURCHASE (₹)", "FREIGHT (₹)", "LOADING (₹)", "ELECTRICITY & CONSUMABLES (₹)", "OTHER (₹)", "TOTAL COST (₹)",
  "ALLOCATED (₹)", "ACTUAL (₹)", "VARIANCE (₹)",
]);

export function isNumericTableColumn(label: string): boolean {
  return NUMERIC_COLUMN.test(label);
}

export function isSummableTableColumn(label: string): boolean {
  return SUMMABLE.has(label.trim().toUpperCase());
}

/** Sum the whole filtered set. Returns null (no total) for ranges, text or mixed units. */
export function sumTableColumn(rows: readonly (readonly unknown[])[], columnIndex: number): string | null {
  let total = 0;
  const units = new Set<string>();
  let count = 0;
  for (const row of rows) {
    const text = String(row[columnIndex] ?? "").replace(/[₹,]/g, "").trim();
    if (!text || text === "—") continue;
    const match = /^([+-]?\d+(?:\.\d+)?)\s*([a-z.]*)$/i.exec(text);
    if (!match) return null;
    total += Number(match[1]);
    units.add(match[2].toLowerCase().replace(/s$/, ""));
    count += 1;
  }
  if (!count || units.size > 1) return null;
  const unit = [...units][0];
  const value = total.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return unit ? `${value} ${unit}` : value;
}
