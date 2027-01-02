import { describe, expect, it } from "vitest";
import { hasCorruptGeneralPurchaseStorage, hasDuplicateGeneralPurchaseBill, isValidGeneralPurchaseDate, isValidGeneralPurchaseRecord } from "./generalPurchaseStorage";

const valid = {
  id: "GP-1", date: "2027-01-02", supplier: "ABC Stones", billNo: "INV-1",
  category: "Consumables", item: "Diamond blade", quantity: 2, unit: "Nos",
  rate: 100, total: 236, gstAmount: 36, gstRate: 18, gstMode: "rate",
};

describe("General Purchase storage integrity", () => {
  it("accepts valid current and past dates and rejects future or malformed dates", () => {
    const today = new Date();
    const todayValue = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowValue = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    expect(isValidGeneralPurchaseDate(todayValue)).toBe(true);
    expect(isValidGeneralPurchaseDate(tomorrowValue)).toBe(false);
    expect(isValidGeneralPurchaseDate("2027-02-30")).toBe(false);
    expect(isValidGeneralPurchaseDate("02-01-2027")).toBe(false);
    expect(isValidGeneralPurchaseDate(null)).toBe(false);
  });

  it("accepts valid rows and legacy rows without optional GST metadata", () => {
    expect(isValidGeneralPurchaseRecord(valid)).toBe(true);
    const legacy = { id: valid.id, date: valid.date, supplier: valid.supplier, billNo: valid.billNo, category: valid.category, item: valid.item, quantity: valid.quantity, unit: valid.unit, rate: valid.rate, total: valid.total };
    expect(isValidGeneralPurchaseRecord(legacy)).toBe(true);
  });

  it("detects malformed array members instead of silently dropping them on save", () => {
    expect(hasCorruptGeneralPurchaseStorage(JSON.stringify([valid, null]))).toBe(true);
    expect(hasCorruptGeneralPurchaseStorage(JSON.stringify([valid, { id: "GP-2", date: null }]))).toBe(true);
  });

  it("accepts an empty or fully valid array and rejects invalid JSON or a non-array root", () => {
    expect(hasCorruptGeneralPurchaseStorage(null)).toBe(false);
    expect(hasCorruptGeneralPurchaseStorage("[]")).toBe(false);
    expect(hasCorruptGeneralPurchaseStorage(JSON.stringify([valid]))).toBe(false);
    expect(hasCorruptGeneralPurchaseStorage("{broken")).toBe(true);
    expect(hasCorruptGeneralPurchaseStorage(JSON.stringify({ id: "GP-1" }))).toBe(true);
  });
});


describe("General Purchase supplier invoice duplicate validation", () => {
  const records = [
    { id: "GP-1", supplier: "ABC Stones", billNo: "INV-100" },
    { id: "GP-2", supplier: "Other Supplier", billNo: "INV-100" },
  ];

  it("blocks the same invoice number for the same supplier, ignoring case and surrounding whitespace", () => {
    expect(hasDuplicateGeneralPurchaseBill(records, " abc stones ", " inv-100 ")).toBe(true);
  });

  it("normalizes repeated internal supplier whitespace before checking duplicates", () => {
    const spacedRecords = [{ id: "GP-3", supplier: "ABC   Stones", billNo: "INV-300" }];
    expect(hasDuplicateGeneralPurchaseBill(spacedRecords, "abc stones", "inv-300")).toBe(true);
  });

  it("allows the same invoice number for a different supplier and allows blank invoice numbers", () => {
    expect(hasDuplicateGeneralPurchaseBill(records, "Another Supplier", "INV-100")).toBe(false);
    expect(hasDuplicateGeneralPurchaseBill(records, "ABC Stones", " ")).toBe(false);
  });

  it("excludes the current record while editing", () => {
    expect(hasDuplicateGeneralPurchaseBill(records, "ABC Stones", "INV-100", "GP-1")).toBe(false);
  });
});
