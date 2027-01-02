import { describe, expect, it } from "vitest";
import { assignDocumentNumber } from "./documentNumbering";

describe("shared document numbering", () => {
  const storage = {} as Storage;
  it("assigns a year-scoped number after the highest existing sequence", () => {
    const year = new Date().getFullYear();
    const existing = [
      { id: "1", documentNo: `JV-${year}-00003` },
      { id: "2", documentNo: `JV-${year}-00009` },
      { id: "3", documentNo: `PV-${year}-00099` },
      { id: "4", documentNo: `JV-${year - 1}-00099` },
    ];
    expect(assignDocumentNumber(storage, { id: "5" }, "JV", existing).documentNo).toBe(`JV-${year}-00010`);
  });
  it("keeps an existing document number unchanged", () => {
    const row = { id: "1", documentNo: "JV-2027-00001" };
    expect(assignDocumentNumber(storage, row, "JV", []).documentNo).toBe(row.documentNo);
  });
  it("rejects unsafe prefixes", () => {
    expect(() => assignDocumentNumber(storage, { id: "1" }, "JV/../../", [])).toThrow("Invalid document number prefix.");
  });
});
