import { describe, expect, it } from "vitest";
import { assignDocumentNumber, assignDocumentNumbers } from "./documentNumbering";

function storage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: key => map.get(key) ?? null,
    key: index => [...map.keys()][index] ?? null,
    removeItem: key => { map.delete(key); },
    setItem: (key, value) => { map.set(key, String(value)); },
  };
}

type TestDocument = { id: string; date: string; documentNo?: string };

describe("persistent document numbering", () => {
  it("assigns sequential numbers by series and year without changing internal IDs", () => {
    const s = storage();
    const first = assignDocumentNumber(s, { id: "internal-a", date: "2026-12-31" } as TestDocument, "JV");
    const second = assignDocumentNumber(s, { id: "internal-b", date: "2026-12-31" } as TestDocument, "JV", [first]);
    const nextYear = assignDocumentNumber(s, { id: "internal-c", date: "2027-01-01" } as TestDocument, "JV", [first, second]);
    const payment = assignDocumentNumber(s, { id: "internal-d", date: "2026-12-31" } as TestDocument, "PV");
    expect(first).toMatchObject({ id: "internal-a", documentNo: "JV-2026-0001" });
    expect(second.documentNo).toBe("JV-2026-0002");
    expect(nextYear.documentNo).toBe("JV-2027-0001");
    expect(payment.documentNo).toBe("PV-2026-0001");
  });

  it("uses the transaction date year even when the date is human-readable and createdAt is later", () => {
    const s = storage();
    const row = assignDocumentNumber(s, { id: "backdated", date: "27 Dec 2024", createdAt: "2026-12-31T12:00:00.000Z" } as TestDocument, "JV");
    expect(row.documentNo).toBe("JV-2024-0001");
  });

  it("repairs duplicate assigned numbers deterministically without changing internal IDs", () => {
    const s = storage();
    const rows: TestDocument[] = [
      { id: "later", date: "20 Dec 2026", documentNo: "JV-2026-0001" },
      { id: "earlier", date: "10 Dec 2026", documentNo: "JV-2026-0001" },
    ];
    const repaired = assignDocumentNumbers(s, rows, () => "JV");
    expect(repaired.find(row => row.id === "earlier")?.documentNo).toBe("JV-2026-0001");
    expect(repaired.find(row => row.id === "later")?.documentNo).toBe("JV-2026-0002");
    expect(new Set(repaired.map(row => row.documentNo)).size).toBe(2);
  });

  it("repairs existing numbers whose prefix or year does not match the record series and date", () => {
    const s = storage();
    const rows: TestDocument[] = [
      { id: "wrong-series", date: "2026-03-01", documentNo: "PV-2026-0007" },
      { id: "wrong-year", date: "2027-01-01", documentNo: "JV-2026-0008" },
      { id: "malformed", date: "2026-04-01", documentNo: "JV-2026-ABC" },
    ];
    const repaired = assignDocumentNumbers(s, rows, () => "JV");
    expect(repaired.find(row => row.id === "wrong-series")?.documentNo).toBe("JV-2026-0001");
    expect(repaired.find(row => row.id === "wrong-year")?.documentNo).toBe("JV-2027-0001");
    expect(repaired.find(row => row.id === "malformed")?.documentNo).toBe("JV-2026-0002");
    expect(new Set(repaired.map(row => row.documentNo)).size).toBe(3);
  });

  it("does not accept a preassigned number from another series or malformed number", () => {
    const s = storage();
    const wrongSeries = assignDocumentNumber(s, { id: "wrong-series", date: "2026-05-01", documentNo: "PV-2026-0001" }, "JV");
    const malformed = assignDocumentNumber(s, { id: "malformed", date: "2026-05-01", documentNo: "JV-2026-ABC" }, "JV", [wrongSeries]);
    expect(wrongSeries.documentNo).toBe("JV-2026-0001");
    expect(malformed.documentNo).toBe("JV-2026-0002");
  });

  it("backfills legacy rows deterministically and preserves assigned numbers on later reads", () => {
    const s = storage();
    const legacy: Array<{ id: string; date: string; documentNo?: string }> = [
      { id: "b", date: "2026-02-01" },
      { id: "a", date: "2026-01-01" },
    ];
    const migrated = assignDocumentNumbers(s, legacy, () => "GP");
    expect(migrated.find(row => row.id === "a")?.documentNo).toBe("GP-2026-0001");
    expect(migrated.find(row => row.id === "b")?.documentNo).toBe("GP-2026-0002");
    expect(assignDocumentNumbers(s, migrated, () => "GP")).toEqual(migrated);
  });
});
