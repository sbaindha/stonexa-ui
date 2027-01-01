export type NumberedRecord = { id: string; date?: string; createdAt?: string; documentNo?: string };

const SEQUENCE_KEY = "stonexa-document-sequences-v1";
type SequenceState = Record<string, number>;

function readSequences(storage: Storage): SequenceState {
  try {
    const value: unknown = JSON.parse(storage.getItem(SEQUENCE_KEY) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as SequenceState : {};
  } catch { return {}; }
}

function yearOf(record: NumberedRecord): string {
  for (const value of [record.date, record.createdAt]) {
    const match = /(?:^|[^0-9])(20\d{2})(?:[^0-9]|$)/.exec(value || "");
    if (match) return match[1];
  }
  return String(new Date().getFullYear());
}

function parseSequence(value: string, series: string, year: string): number {
  const match = new RegExp(`^${series}-${year}-(\\d+)$`).exec(value);
  return match ? Number(match[1]) || 0 : 0;
}

/** Assigns and persists a human-readable document number without changing the internal ID. */
export function assignDocumentNumber<T extends NumberedRecord>(
  storage: Storage, record: T, series: string, existing: T[] = []
): T {
  const year = yearOf(record);
  const expectedPattern = new RegExp(`^${series}-${year}-\\d+export type NumberedRecord = { id: string; date?: string; createdAt?: string; documentNo?: string };

const SEQUENCE_KEY = "stonexa-document-sequences-v1";
type SequenceState = Record<string, number>;

function readSequences(storage: Storage): SequenceState {
  try {
    const value: unknown = JSON.parse(storage.getItem(SEQUENCE_KEY) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as SequenceState : {};
  } catch { return {}; }
}

function yearOf(record: NumberedRecord): string {
  for (const value of [record.date, record.createdAt]) {
    const match = /(?:^|[^0-9])(20\d{2})(?:[^0-9]|$)/.exec(value || "");
    if (match) return match[1];
  }
  return String(new Date().getFullYear());
}

function parseSequence(value: string, series: string, year: string): number {
  const match = new RegExp(`^${series}-${year}-(\\d+)$`).exec(value);
  return match ? Number(match[1]) || 0 : 0;
}

/** Assigns and persists a human-readable document number without changing the internal ID. */
export function assignDocumentNumber<T extends NumberedRecord>(
  storage: Storage, record: T, series: string, existing: T[] = []
): T {
);
  const isValidExistingNumber = Boolean(record.documentNo && expectedPattern.test(record.documentNo));
  const isUniqueExistingNumber = Boolean(record.documentNo && !existing.some(row => row.id !== record.id && row.documentNo === record.documentNo));
  if (isValidExistingNumber && isUniqueExistingNumber) return record;
  if (record.documentNo) record = { ...record, documentNo: undefined };
  const key = `${series}:${year}`;
  const state = readSequences(storage);
  const highestExisting = existing.reduce((max, row) => Math.max(max, parseSequence(row.documentNo || "", series, year)), 0);
  const storedSequence = Number(state[key]);
  const safeStoredSequence = Number.isFinite(storedSequence) && storedSequence > 0 ? Math.floor(storedSequence) : 0;
  const next = Math.max(safeStoredSequence, highestExisting) + 1;
  const documentNo = `${series}-${year}-${String(next).padStart(4, "0")}`;
  storage.setItem(SEQUENCE_KEY, JSON.stringify({ ...state, [key]: next }));
  return { ...record, documentNo };
}

export function assignDocumentNumbers<T extends NumberedRecord>(
  storage: Storage, records: T[], seriesFor: (record: T) => string
): T[] {
  const next = records.slice();
  const ordered = records.map((record, index) => ({ record, index }))
    .sort((a, b) => (a.record.date || a.record.createdAt || "").localeCompare(b.record.date || b.record.createdAt || "") || a.record.id.localeCompare(b.record.id));
  const seen = new Set<string>();
  const needsNumbering: Array<{ record: T; index: number }> = [];
  for (const item of ordered) {
    const series = seriesFor(item.record);
    const year = yearOf(item.record);
    const key = `${series}:${year}:${item.record.documentNo || ""}`;
    const validNumber = Boolean(item.record.documentNo && new RegExp(`^${series}-${year}-\\d+export type NumberedRecord = { id: string; date?: string; createdAt?: string; documentNo?: string };

const SEQUENCE_KEY = "stonexa-document-sequences-v1";
type SequenceState = Record<string, number>;

function readSequences(storage: Storage): SequenceState {
  try {
    const value: unknown = JSON.parse(storage.getItem(SEQUENCE_KEY) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as SequenceState : {};
  } catch { return {}; }
}

function yearOf(record: NumberedRecord): string {
  for (const value of [record.date, record.createdAt]) {
    const match = /(?:^|[^0-9])(20\d{2})(?:[^0-9]|$)/.exec(value || "");
    if (match) return match[1];
  }
  return String(new Date().getFullYear());
}

function parseSequence(value: string, series: string, year: string): number {
  const match = new RegExp(`^${series}-${year}-(\\d+)$`).exec(value);
  return match ? Number(match[1]) || 0 : 0;
}

/** Assigns and persists a human-readable document number without changing the internal ID. */
export function assignDocumentNumber<T extends NumberedRecord>(
  storage: Storage, record: T, series: string, existing: T[] = []
): T {
  const year = yearOf(record);
  const expectedPattern = new RegExp(`^${series}-${year}-\\d+export type NumberedRecord = { id: string; date?: string; createdAt?: string; documentNo?: string };

const SEQUENCE_KEY = "stonexa-document-sequences-v1";
type SequenceState = Record<string, number>;

function readSequences(storage: Storage): SequenceState {
  try {
    const value: unknown = JSON.parse(storage.getItem(SEQUENCE_KEY) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as SequenceState : {};
  } catch { return {}; }
}

function yearOf(record: NumberedRecord): string {
  for (const value of [record.date, record.createdAt]) {
    const match = /(?:^|[^0-9])(20\d{2})(?:[^0-9]|$)/.exec(value || "");
    if (match) return match[1];
  }
  return String(new Date().getFullYear());
}

function parseSequence(value: string, series: string, year: string): number {
  const match = new RegExp(`^${series}-${year}-(\\d+)$`).exec(value);
  return match ? Number(match[1]) || 0 : 0;
}

/** Assigns and persists a human-readable document number without changing the internal ID. */
export function assignDocumentNumber<T extends NumberedRecord>(
  storage: Storage, record: T, series: string, existing: T[] = []
): T {
);
  const isValidExistingNumber = Boolean(record.documentNo && expectedPattern.test(record.documentNo));
  const isUniqueExistingNumber = Boolean(record.documentNo && !existing.some(row => row.id !== record.id && row.documentNo === record.documentNo));
  if (isValidExistingNumber && isUniqueExistingNumber) return record;
  if (record.documentNo) record = { ...record, documentNo: undefined };
  const key = `${series}:${year}`;
  const state = readSequences(storage);
  const highestExisting = existing.reduce((max, row) => Math.max(max, parseSequence(row.documentNo || "", series, year)), 0);
  const storedSequence = Number(state[key]);
  const safeStoredSequence = Number.isFinite(storedSequence) && storedSequence > 0 ? Math.floor(storedSequence) : 0;
  const next = Math.max(safeStoredSequence, highestExisting) + 1;
  const documentNo = `${series}-${year}-${String(next).padStart(4, "0")}`;
  storage.setItem(SEQUENCE_KEY, JSON.stringify({ ...state, [key]: next }));
  return { ...record, documentNo };
}

export function assignDocumentNumbers<T extends NumberedRecord>(
  storage: Storage, records: T[], seriesFor: (record: T) => string
): T[] {
  const next = records.slice();
  const ordered = records.map((record, index) => ({ record, index }))
    .sort((a, b) => (a.record.date || a.record.createdAt || "").localeCompare(b.record.date || b.record.createdAt || "") || a.record.id.localeCompare(b.record.id));
  const seen = new Set<string>();
  const needsNumbering: Array<{ record: T; index: number }> = [];
  for (const item of ordered) {
    const series = seriesFor(item.record);
).test(item.record.documentNo));
    if (!validNumber) {
      const unnumbered = { ...item.record, documentNo: undefined } as T;
      next[item.index] = unnumbered;
      needsNumbering.push({ record: unnumbered, index: item.index });
    } else if (seen.has(key)) {
      const unnumbered = { ...item.record, documentNo: undefined } as T;
      next[item.index] = unnumbered;
      needsNumbering.push({ record: unnumbered, index: item.index });
    } else {
      seen.add(key);
    }
  }
  for (const item of needsNumbering) {
    const numbered = assignDocumentNumber(storage, item.record, seriesFor(item.record), next);
    next[item.index] = numbered;
  }
  return next;
}

export function journalSeries(type: string, description = "", sourceId = ""): string {
  const label = `${type} ${description} ${sourceId}`.toLowerCase();
  if (label.includes("reversal") || type === "REVERSAL") return "RV";
  if (label.includes("purchase_return") || label.includes("purchase return")) return "PRV";
  if (label.includes("advance_adjustment") || label.includes("advance adjustment")) return "AADJ";
  if (label.includes("advance")) return "ADV";
  if (label.includes("tds")) return "TDS";
  if (label.includes("credit note")) return "CN";
  if (label.includes("debit note")) return "DN";
  if (label.includes("transporter bill")) return "TV";
  if (label.includes("payment") || label.includes("settlement")) return "PV";
  if (label.includes("receipt")) return "RCV";
  return "JV";
}

export function inventorySeries(movement: string, reverses?: string): string {
  if (reverses) return "SRV";
  return movement === "IN" ? "SIN" : movement === "OUT" ? "SOUT" : "SADJ";
}
