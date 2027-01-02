import { describe, expect, it } from "vitest";
import { createBlockPurchaseAdvanceAdjustmentEntry } from "./blockPurchaseAdvanceAccounting";

describe("Block Purchase advance allocation accounting", () => {
  it("debits supplier payable and credits the supplier advance asset", () => {
    const entry = createBlockPurchaseAdvanceAdjustmentEntry("BP-1", "ABC Stones", "INV-1", {
      id: "ADV-ADJ-1", date: "2027-01-02", amount: "750", notes: "Part allocation",
    });
    expect(entry.sourceId).toBe("BLOCK-PURCHASE-ADVANCE-ALLOCATION:BP-1:ADV-ADJ-1");
    expect(entry.sourceModule).toBe("block-purchase");
    expect(entry.type).toBe("PURCHASE_ADVANCE_ADJUSTMENT");
    expect(entry.lines).toEqual([
      { account: "Accounts Payable - ABC Stones", debit: 750, credit: 0 },
      { account: "Supplier Advances - ABC Stones", debit: 0, credit: 750 },
    ]);
    expect(entry.lines.reduce((sum, line) => sum + line.debit, 0)).toBe(entry.lines.reduce((sum, line) => sum + line.credit, 0));
  });

  it("rejects invalid amounts, dates and missing supplier details", () => {
    expect(() => createBlockPurchaseAdvanceAdjustmentEntry("BP-1", "ABC Stones", "INV-1", {
      id: "A1", date: "2027-01-02", amount: 0,
    })).toThrow(/greater than zero/i);
    expect(() => createBlockPurchaseAdvanceAdjustmentEntry("BP-1", "ABC Stones", "INV-1", {
      id: "A1", date: "2027-02-31", amount: 100,
    })).toThrow(/valid advance adjustment date/i);
    expect(() => createBlockPurchaseAdvanceAdjustmentEntry("BP-1", " ", "INV-1", {
      id: "A1", date: "2027-01-02", amount: 100,
    })).toThrow(/supplier/i);
  });
});
