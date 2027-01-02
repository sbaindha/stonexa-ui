import { describe, expect, it } from "vitest";
import { calculateNetGstPosition } from "./gstLedgerPosition";

describe("net GST ledger position", () => {
  it("nets input GST credit against output GST payable", () => {
    const accounts = [
      { name: "Input CGST", group: "Asset" as const },
      { name: "Input SGST", group: "Asset" as const },
      { name: "Output CGST", group: "Liability" as const },
      { name: "Output SGST", group: "Liability" as const },
    ];
    expect(calculateNetGstPosition(accounts, {
      "Input CGST": 500,
      "Input SGST": 500,
      "Output CGST": -750,
      "Output SGST": -750,
    })).toBe(-500);
  });

  it("returns a positive net input credit when input tax exceeds output tax", () => {
    expect(calculateNetGstPosition([
      { name: "Input IGST Credit", group: "Asset" },
      { name: "Output IGST", group: "Liability" },
    ], { "Input IGST Credit": 1800, "Output IGST": -1200 })).toBe(600);
  });

  it("ignores unrelated accounts and GST accounts outside asset/liability groups", () => {
    expect(calculateNetGstPosition([
      { name: "Cash & Bank", group: "Asset" },
      { name: "GST Expense", group: "Expense" },
      { name: "GST Payable", group: "Liability" },
    ], { "Cash & Bank": 9000, "GST Expense": 500, "GST Payable": -200 })).toBe(-200);
  });

  it("treats missing and non-finite balances as zero", () => {
    expect(calculateNetGstPosition([
      { name: "Input GST", group: "Asset" },
      { name: "GST Payable", group: "Liability" },
    ], { "Input GST": Number.NaN })).toBe(0);
  });
});
