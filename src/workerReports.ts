export type WorkerIssueReport = { text: string; at: string };

const STORAGE_KEY = "stonexa-reports-v1";

/** Append a worker issue report without silently discarding malformed or inaccessible local data. */
export function appendWorkerReport(
  storage: Pick<Storage, "getItem" | "setItem">,
  text: string,
  at = new Date().toISOString(),
): number {
  const cleanText = text.trim();
  if (!cleanText) throw new Error("Issue description is required.");

  let stored: unknown;
  try {
    stored = JSON.parse(storage.getItem(STORAGE_KEY) ?? "[]") as unknown;
  } catch {
    throw new Error("Saved issue reports are malformed. Export a backup before continuing.");
  }
  if (!Array.isArray(stored)) {
    throw new Error("Saved issue reports have an invalid format. Export a backup before continuing.");
  }
  const reports: WorkerIssueReport[] = [];
  for (const item of stored) {
    if (typeof item !== "object" || item === null || !("text" in item) || !("at" in item)
      || typeof item.text !== "string" || typeof item.at !== "string") {
      throw new Error("Saved issue reports contain an invalid record. Export a backup before continuing.");
    }
    reports.push({ text: item.text, at: item.at });
  }

  const next = [...reports, { text: cleanText, at }];
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    throw new Error("The issue report could not be saved. Check browser storage space and permissions.");
  }
  return next.length;
}
