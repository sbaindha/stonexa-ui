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

  it("rejects approval rows missing required fields instead of treating them as an empty list", () => {
    expect(hasCorruptFinanceStorage(JSON.stringify([{ id: "APR-1", type: "Payment approval", entity: "PV-1", status: "Pending" }]), "approvals")).toBe(true);
    expect(hasCorruptFinanceStorage(JSON.stringify([{ id: "APR-1", type: "Payment approval", entity: "PV-1", detail: "₹ 2,00,000", status: "Pending", at: "2027-01-02T00:00:00.000Z" }]), "approvals")).toBe(false);
  });

  it("accepts absent storage as a new empty dataset", () => {
    expect(hasCorruptFinanceStorage(null, "accounts")).toBe(false);
    expect(hasCorruptFinanceStorage(null, "bank")).toBe(false);
  });
});
