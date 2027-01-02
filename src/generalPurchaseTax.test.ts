import { describe, expect, it } from "vitest";
import { isValidGeneralPurchaseGstInput } from "./generalPurchaseTax";

describe("General Purchase GST input validation", () => {
  it("validates the percentage only in rate mode", () => {
    expect(isValidGeneralPurchaseGstInput("rate", 18, 0)).toBe(true);
    expect(isValidGeneralPurchaseGstInput("rate", 100.01, 0)).toBe(false);
    expect(isValidGeneralPurchaseGstInput("rate", Number.NaN, 0)).toBe(false);
  });

  it("validates the entered amount only in manual mode", () => {
    expect(isValidGeneralPurchaseGstInput("manual", 150, 180)).toBe(true);
    expect(isValidGeneralPurchaseGstInput("manual", Number.NaN, 180)).toBe(true);
    expect(isValidGeneralPurchaseGstInput("manual", 150, -1)).toBe(false);
    expect(isValidGeneralPurchaseGstInput("manual", 150, Number.NaN)).toBe(false);
  });
});
