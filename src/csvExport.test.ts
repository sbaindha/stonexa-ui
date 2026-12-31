import { describe, expect, it } from "vitest";
import { buildCsv, csvCell } from "./csvExport";

describe("safe CSV export", () => {
  it("quotes commas, quotes and line breaks correctly", () => {
    expect(csvCell('Stone, "A"\nDepot')).toBe('"Stone, ""A""\nDepot"');
  });
  it("neutralizes formula-like untrusted text", () => {
    expect(csvCell("=1+1")).toBe('"\'=1+1"');
    expect(csvCell("+SUM(A1:A2)")).toBe('"\'+SUM(A1:A2)"');
    expect(csvCell("@cmd")).toBe('"\'@cmd"');
    expect(csvCell("  =1+1")).toBe('"\'  =1+1"');
    expect(csvCell("-danger")).toBe('"\'-danger"');
  });
  it("keeps numeric values numeric and creates CRLF-delimited rows", () => {
    expect(csvCell(-125.5)).toBe('"-125.5"');
    expect(buildCsv([["Supplier", "Amount"], ["ABC", 125.5]])).toBe('"Supplier","Amount"\r\n"ABC","125.5"');
  });
});
