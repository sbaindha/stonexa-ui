import { describe, expect, it } from "vitest";
import { hasCorruptFinanceStorage } from "./financeStorageIntegrity";

describe("Accounting local storage integrity", () => {
  it("accepts valid account and bank statement arrays", () => {
    expect(hasCorruptFinanceStorage(JSON.stringify([
      { code: "1000", name: "Cash & Bank", group: "Asset", opening: 100, active: true },
    ]), "accounts")).toBe(false);
    expect(hasCorruptFinanceStorage(JSON.stringify([
      { id: "B-1", date: "2027-01-02", description: "Bank debit", amount: -100, reference: "R1", matched: "" },
    ]), "bank")).toBe(false);
  });

  it("rejects malformed JSON, non-array roots and invalid rows", () => {
    for (const raw of ["{bad", JSON.stringify({}), JSON.stringify([null]), JSON.stringify([{}])]) {
      expect(hasCorruptFinanceStorage(raw, "accounts")).toBe(true);
      expect(hasCorruptFinanceStorage(raw, "bank")).toBe(true);
    }
  });

  it("accepts absent storage as a new empty dataset", () => {
    expect(hasCorruptFinanceStorage(null, "accounts")).toBe(false);
    expect(hasCorruptFinanceStorage(null, "bank")).toBe(false);
  });
});
