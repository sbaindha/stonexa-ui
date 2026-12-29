import { describe, expect, it } from "vitest";
import { hasDuplicateIds, hasDuplicateInvoice, hasDuplicatePermanentBlockIds, hasDuplicateTransporterBill, isBillTotalSufficientForPayments, isValidDateOnly } from "./blockPurchaseIntegrity";

describe("Block Purchase data integrity", () => {
  it("accepts real calendar dates and rejects impossible dates", () => {
    expect(isValidDateOnly("2026-12-28")).toBe(true);
    expect(isValidDateOnly("2026-02-30")).toBe(false);
    expect(isValidDateOnly("28-12-2026")).toBe(false);
  });
  it("detects duplicate IDs regardless of case and whitespace", () => {
    expect(hasDuplicateIds(["BP-1", " bp-1 "])).toBe(true);
    expect(hasDuplicateIds(["BP-1", "BP-2"])).toBe(false);
    expect(hasDuplicateIds(["", "BP-2"])).toBe(true);
  });
  it("checks invoice uniqueness per supplier, excluding the current purchase", () => {
    const rows = [{ id: "BP-1", supplier: "ABC Stone", invoiceNo: "INV-01" }];
    expect(hasDuplicateInvoice(rows, "BP-2", " abc stone ", " inv-01 ")).toBe(true);
    expect(hasDuplicateInvoice(rows, "BP-1", "ABC Stone", "INV-01")).toBe(false);
    expect(hasDuplicateInvoice(rows, "BP-2", "Other Supplier", "INV-01")).toBe(false);
  });
  it("detects duplicate permanent block IDs", () => {
    expect(hasDuplicatePermanentBlockIds(["BLK-1", "BLK-2"])).toBe(false);
    expect(hasDuplicatePermanentBlockIds(["BLK-1", "blk-1"])).toBe(true);
  });
  it("prevents reducing a supplier bill below payments already recorded", () => {
    expect(isBillTotalSufficientForPayments(1000, 900)).toBe(true);
    expect(isBillTotalSufficientForPayments(899, 900)).toBe(false);
    expect(isBillTotalSufficientForPayments(899.996, 900)).toBe(true);
    expect(isBillTotalSufficientForPayments(Number.NaN, 100)).toBe(false);
  });
});


describe("transporter bill uniqueness", () => {
  const rows = [{ id: "P-1", transporterName: "Fast Freight", transporterBillNo: "TR-001" }];
  it("blocks the same bill number for the same transporter, case-insensitively", () => {
    expect(hasDuplicateTransporterBill(rows, "P-2", " fast freight ", "tr-001")).toBe(true);
  });
  it("allows same bill number for another transporter and current record edits", () => {
    expect(hasDuplicateTransporterBill(rows, "P-2", "Other Freight", "TR-001")).toBe(false);
    expect(hasDuplicateTransporterBill(rows, "P-1", "Fast Freight", "TR-001")).toBe(false);
  });
});
