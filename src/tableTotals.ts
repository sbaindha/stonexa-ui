const NUMERIC_COLUMN = /₹|AMOUNT|TOTAL|QTY|QUANTITY|WEIGHT|VOLUME|SQ\.?FT|AREA|DEBIT|CREDIT|BALANCE|FREIGHT|ROYALTY|COST|PRICE|RATE|REVENUE|PROFIT|EARNINGS|DEDUCTIONS|NET PAY|GST|TAXABLE VALUE/i;
const SUMMABLE_COLUMN = /AMOUNT|TOTAL|QTY|QUANTITY|WEIGHT|VOLUME|SQ\.?FT|AREA|DEBIT|CREDIT|FREIGHT|ROYALTY|PURCHASE|LOADING|REVENUE|PROFIT|EARNINGS|DEDUCTIONS|NET PAY|GST|TAXABLE VALUE|ALLOCATED|ACTUAL|VARIANCE|BLOCK COST|CUTTING|POLISHING|LABOUR COST|MACHINE COST|OTHER|ELECTRICITY|CONSUMABLES/i;

/** Identify columns whose values should be visually aligned as numeric data. */
export function isNumericTableColumn(label: string): boolean {
  return NUMERIC_COLUMN.test(label);
}

/** Running balances and per-unit rates are not additive and must not be totalled. */
export function isSummableTableColumn(label: string): boolean {
  return SUMMABLE_COLUMN.test(label) && !/RATE|BALANCE/i.test(label) && !(/COST/i.test(label) && label.includes("/"));
}

/** Sum a complete filtered result set, not just the currently visible page. */
export function sumTableColumn(rows: readonly (readonly unknown[])[], columnIndex: number): string | null {
  const values = rows
    .map(row => Number.parseFloat(String(row[columnIndex] ?? "").replace(/,/g, "").replace(/[^\d.-]/g, "")))
    .filter(Number.isFinite);
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
