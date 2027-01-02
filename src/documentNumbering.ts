/** Assigns a readable, year-scoped document number without changing the immutable record ID.
 * The supplied ledger is the source of truth, so failed transactions do not consume numbers. */
export type NumberedDocument = { id: string; documentNo?: string };

export function assignDocumentNumber<T extends NumberedDocument>(
  _storage: Storage,
  entry: T,
  prefix: string,
  existing: readonly NumberedDocument[],
): T & { documentNo: string } {
  if (entry.documentNo?.trim()) return entry as T & { documentNo: string };
  const normalizedPrefix = prefix.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9-]{0,11}$/.test(normalizedPrefix)) {
    throw new Error("Invalid document number prefix.");
  }
  const year = new Date().getFullYear();
  const stem = `${normalizedPrefix}-${year}-`;
  const maxSequence = existing.reduce((max, row) => {
    const value = row.documentNo ?? "";
    if (!value.startsWith(stem)) return max;
    const sequence = Number(value.slice(stem.length));
    return Number.isSafeInteger(sequence) && sequence > max ? sequence : max;
  }, 0);
  return { ...entry, documentNo: `${stem}${String(maxSequence + 1).padStart(5, "0")}` };
}
