import { describe, expect, it } from "vitest";
import { validateNewAccount } from "./accountIntegrity";

describe("chart of accounts input integrity", () => {
  const accounts = [{ code: "6100", name: "Repairs & Maintenance" }];
  it("requires non-empty unique codes and names independent of case and whitespace", () => {
    expect(validateNewAccount(accounts, " 6100 ", "Other", 0)).toBe(false);
    expect(validateNewAccount(accounts, "6200", " repairs   & maintenance ", 0)).toBe(false);
    expect(validateNewAccount(accounts, "6200", "Power Expense", 0)).toBe(true);
  });
  it("rejects negative and non-finite opening balances", () => {
    expect(validateNewAccount(accounts, "6200", "Power", -1)).toBe(false);
    expect(validateNewAccount(accounts, "6200", "Power", Number.NaN)).toBe(false);
    expect(validateNewAccount(accounts, "6200", "Power", Number.POSITIVE_INFINITY)).toBe(false);
  });
  it("rejects blank identity fields", () => {
    expect(validateNewAccount(accounts, " ", "Power", 0)).toBe(false);
    expect(validateNewAccount(accounts, "6200", " ", 0)).toBe(false);
  });
});
