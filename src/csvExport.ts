/** Escapes CSV fields and neutralizes spreadsheet formula injection in untrusted text. */
export function csvCell(value: string | number | boolean | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && /^[\\u0000-\\u0020]*[=+\\-@]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}

export function buildCsv(rows: Array<Array<string | number | boolean | null | undefined>>): string {
  return rows.map(row => row.map(csvCell).join(",")).join("\r\n");
}
