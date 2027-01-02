import { describe, expect, it } from "vitest";
import { hasCorruptGeneralPurchaseStorage, isValidGeneralPurchaseDate, isValidGeneralPurchaseRecord } from "./generalPurchaseStorage";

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
