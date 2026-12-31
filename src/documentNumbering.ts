export type NumberedRecord = { id: string; date: string; documentNo?: string };

const SEQUENCE_KEY = "stonexa-document-sequences-v1";
type SequenceState = Record<string, number>;

function readSequences(storage: Storage): SequenceState {
  try {
    const value: unknown = JSON.parse(storage.getItem(SEQUENCE_KEY) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as SequenceState : {};
  } catch { return {}; }
}

function yearOf(date: string): string {
  return /^\d{4}/.test(date) ? date.slice(0, 4) : String(new Date().getFullYear());
}

function parseSequence(value: string, series: string, year: string): number {
  const match = new RegExp(`^${series}-${year}-(\\d+)$`).exec(value);
  return match ? Number(match[1]) || 0 : 0;
}

/** Assigns and persists a human-readable document number without changing the internal ID. */
export function assignDocumentNumber<T extends NumberedRecord>(
  storage: Storage, record: T, series: string, existing: NumberedRecord[] = []
): T {
  if (record.documentNo) return record;
  const year = yearOf(record.date);
  const key = `${series}:${year}`;
  const state = readSequences(storage);
  const highestExisting = existing.reduce((max, row) => Math.max(max, parseSequence(row.documentNo || "", series, year)), 0);
  const next = Math.max(Number(state[key]) || 0, highestExisting) + 1;
  const documentNo = `${series}-${year}-${String(next).padStart(4, "0")}`;
  storage.setItem(SEQUENCE_KEY, JSON.stringify({ ...state, [key]: next }));
  return { ...record, documentNo };
}

export function assignDocumentNumbers<T extends NumberedRecord>(
  storage: Storage, records: T[], seriesFor: (record: T) => string
): T[] {
  let next = records.slice();
  const ordered = records.map((record, index) => ({ record, index }))
    .filter(({ record }) => !record.documentNo)
    .sort((a, b) => a.record.date.localeCompare(b.record.date) || a.record.id.localeCompare(b.record.id));
  for (const item of ordered) {
    const series = seriesFor(item.record);
    const numbered = assignDocumentNumber(storage, item.record, series, next);
    next[item.index] = numbered;
  }
  return next;
}

export function journalSeries(type: string): string {
  switch (type) {
    case "PURCHASE_RETURN": return "PRV";
    case "PURCHASE_PAYMENT": return "PV";
    case "PURCHASE_ADVANCE": return "ADV";
    case "PURCHASE_ADVANCE_ADJUSTMENT": return "AADJ";
    case "REVERSAL": return "RV";
    default: return "JV";
  }
}

export function inventorySeries(movement: string, reverses?: string): string {
  if (reverses) return "SRV";
  return movement === "IN" ? "SIN" : movement === "OUT" ? "SOUT" : "SADJ";
}
