import { describe, expect, it } from "vitest";
import { collectPurchasePaymentReferences, hasDuplicateIds, hasDuplicateInvoice, hasDuplicatePermanentBlockIds, hasDuplicateTransporterBill, isBillTotalSufficientForPayments, isValidDateOnly, isValidStoredSupplierBill, isValidStoredPurchaseTrip, isValidStoredSupplierAdjustmentNote } from "./blockPurchaseIntegrity";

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
describe("stored Block Purchase supplier bill integrity", () => {
  const bill = {
    invoiceNo: "INV-1", billDate: "2027-01-02", taxableAmount: "100000", gstRate: "18",
    freight: "1000", loadingExpense: "500", royalty: "200", otherExpense: "100",
    notes: "", savedAt: "2027-01-02T00:00:00.000Z", ownTruckFreight: "750",
  };
  it("accepts valid bill amounts including own-truck freight", () => {
    expect(isValidStoredSupplierBill(bill)).toBe(true);
    expect(isValidStoredSupplierBill({ ...bill, ownTruckFreight: undefined })).toBe(true);
  });
  it("validates the own-truck freight journal reference", () => {
    expect(isValidStoredSupplierBill({ ...bill, ownTruckFreightVoucherId: "JV-TRUCK-1" })).toBe(true);
    expect(isValidStoredSupplierBill({ ...bill, ownTruckFreightVoucherId: 123 })).toBe(false);
  });
  it("rejects malformed own-truck freight and other optional cost fields", () => {
    expect(isValidStoredSupplierBill({ ...bill, ownTruckFreight: "-750" })).toBe(false);
    expect(isValidStoredSupplierBill({ ...bill, ownTruckFreight: "NaN" })).toBe(false);
    expect(isValidStoredSupplierBill({ ...bill, freightRate: "-2" })).toBe(false);
    expect(isValidStoredSupplierBill({ ...bill, transportKm: "not-a-number" })).toBe(false);
    expect(isValidStoredSupplierBill({ ...bill, discount: "100001" })).toBe(false);
    expect(isValidStoredSupplierBill({ ...bill, gstRate: "101" })).toBe(false);
  });
  it("rejects invalid bill dates and inconsistent manual GST", () => {
    expect(isValidStoredSupplierBill({ ...bill, billDate: "2027-02-30" })).toBe(false);
    expect(isValidStoredSupplierBill({ ...bill, gstMode: "manual", gstInclusive: true, gstAmount: "100001" })).toBe(false);
  });
});
describe("stored Block Purchase trip and supplier note integrity", () => {
  it("rejects invalid trip dates, expenses, weights and duplicate block references", () => {
    const trip = { id: "TR-1", date: "2027-01-02", vehicleNo: "RJ-01", blockIds: ["B1", "B2"], freight: "500", grossWeightTon: "20", tareWeightTon: "5" };
    expect(isValidStoredPurchaseTrip(trip)).toBe(true);
    expect(isValidStoredPurchaseTrip({ ...trip, freight: "-500" })).toBe(false);
    expect(isValidStoredPurchaseTrip({ ...trip, grossWeightTon: "NaN" })).toBe(false);
    expect(isValidStoredPurchaseTrip({ ...trip, date: "2027-02-30" })).toBe(false);
    expect(isValidStoredPurchaseTrip({ ...trip, blockIds: ["B1", "b1"] })).toBe(false);
  });
  it("rejects supplier notes with invalid dates, amounts or missing reasons", () => {
    const note = { id: "NOTE-1", kind: "CREDIT", number: "CN-1", date: "2027-01-02", amount: "500", reason: "Rate difference" };
    expect(isValidStoredSupplierAdjustmentNote(note)).toBe(true);
    expect(isValidStoredSupplierAdjustmentNote({ ...note, date: "2027-02-30" })).toBe(false);
    expect(isValidStoredSupplierAdjustmentNote({ ...note, amount: "-1" })).toBe(false);
    expect(isValidStoredSupplierAdjustmentNote({ ...note, reason: " " })).toBe(false);
    expect(isValidStoredSupplierAdjustmentNote({ ...note, number: " " })).toBe(false);
  });
});


describe("global Block Purchase payment references", () => {
  it("collects supplier and transporter references across all purchases", () => {
    const drafts = [
      { payments: [{ id: "P1", reference: "UTR-001" }], transporterPayments: [{ id: "T1", reference: "CHQ-001" }] },
      { payments: [{ id: "P2", reference: "UPI-002" }] },
    ];
    expect(collectPurchasePaymentReferences(drafts)).toEqual(["UTR-001", "CHQ-001", "UPI-002"]);
  });

  it("excludes the payment currently being edited", () => {
    const drafts = [{ payments: [{ id: "P1", reference: "UTR-001" }, { id: "P2", reference: "UTR-002" }] }];
    expect(collectPurchasePaymentReferences(drafts, "P1")).toEqual(["UTR-002"]);
  });

  it("ignores malformed legacy payment rows without throwing", () => {
    expect(collectPurchasePaymentReferences([{ payments: [null, {}, { id: "P1", reference: " " }] }])).toEqual([]);
  });
});
