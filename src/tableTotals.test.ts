import { describe, expect, it } from "vitest";
import { isNumericTableColumn, isSummableTableColumn, sumTableColumn } from "./tableTotals";

describe("premium table numeric columns", () => {
  it("recognizes currency, quantity, area and rate columns for alignment", () => {
    expect(isNumericTableColumn("PURCHASE (₹)")).toBe(true);
    expect(isNumericTableColumn("AREA (SQ.FT)")).toBe(true);
    expect(isNumericTableColumn("WEIGHT (KG)")).toBe(true);
    expect(isNumericTableColumn("RATE (₹/SQ.FT)")).toBe(true);
    expect(isNumericTableColumn("SUPPLIER")).toBe(false);
  });

  it("does not add running balances or per-unit rates", () => {
    expect(isSummableTableColumn("BALANCE (₹)")).toBe(false);
    expect(isSummableTableColumn("RATE (₹/SQ.FT)")).toBe(false);
    expect(isSummableTableColumn("COST / SQ.FT")).toBe(false);
    expect(isSummableTableColumn("TOTAL COST (₹)")).toBe(true);
    expect(isSummableTableColumn("AREA (SQ.FT)")).toBe(true);
    expect(isSummableTableColumn("OTHER (₹)")).toBe(true);
    expect(isSummableTableColumn("COST (₹)")).toBe(true);
    expect(isSummableTableColumn("LANDED COST")).toBe(true);
    expect(isSummableTableColumn("PRODUCTION COST (₹)")).toBe(true);
  });

  it("sums formatted currency and quantity values across all filtered rows", () => {
    expect(sumTableColumn([["₹1,200.50"], ["₹2,000"], ["—"], [""]], 0)).toBe("3,200.5");
    expect(sumTableColumn([["12.5"], ["7.5"], ["0"]], 0)).toBe("20");
  });

  it("returns null when a column has no numeric values", () => {
    expect(sumTableColumn([["—"], [""]], 0)).toBeNull();
  });
});

describe("totals are withheld when they would mislead", () => {
  it("rejects mixed units and ranges", () => {
    expect(sumTableColumn([["2 Blocks"], ["12 Items"]], 0)).toBeNull();
    expect(sumTableColumn([["8-10"], ["6-8"]], 0)).toBeNull();
  });
  it("preserves the first-seen unit label while comparing normalized units", () => {
    expect(sumTableColumn([["2 Blocks"], ["3 Blocks"]], 0)).toBe("5 Blocks");
    expect(sumTableColumn([["8 MT"], ["2 MT"]], 0)).toBe("10 MT");
  });

  it("only totals listed columns", () => {
    for (const label of ["ACTUAL THICKNESS", "GSTIN", "GST %", "PURCHASE NO.", "PURCHASE DATE"]) expect(isSummableTableColumn(label)).toBe(false);
  });
});
