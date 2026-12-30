import { describe, expect, it } from "vitest";
import { calculateAdvanceBalances, hasDuplicateAdvanceAdjustment, isValidAdvanceAdjustment } from "./advanceAdjustments";

describe("supplier advance adjustment", () => {
  it("separates received, adjusted and available advance", () => {
    expect(calculateAdvanceBalances(
      [{ amount: "40000", isAdvance: true }, { amount: "5000", isAdvance: false }],
      [{ amount: "15000" }], 100000, 5000,
    )).toEqual({ received: 40000, adjusted: 15000, available: 25000, adjustableNow: 25000 });
  });
  it("caps adjustment to remaining bill capacity after non-advance payments", () => {
    expect(calculateAdvanceBalances([{ amount: 50000, isAdvance: true }], [], 30000, 10000).adjustableNow).toBe(20000);
  });
  it("excludes reversed adjustments from the active allocation", () => {
    expect(calculateAdvanceBalances([{ amount: 1000, isAdvance: true }], [{ amount: 300 }, { amount: 200, reversedAt: "2026-12-29T10:00:00Z" }]).adjusted).toBe(300);
  });
  it("does not treat ordinary supplier payments as advances", () => {
    expect(calculateAdvanceBalances([{ amount: 9000 }]).received).toBe(0);
  });
  it("rejects zero, negative, nonnumeric and over-limit adjustments", () => {
    expect(isValidAdvanceAdjustment(100, 100)).toBe(true);
    expect(isValidAdvanceAdjustment(100.01, 100)).toBe(false);
    expect(isValidAdvanceAdjustment(0, 100)).toBe(false);
    expect(isValidAdvanceAdjustment("abc", 100)).toBe(false);
  });
  it("blocks a duplicate active adjustment but allows distinct or reversed ones", () => {
    const existing = [{ date: "2026-12-29", amount: "100.00", notes: "Against bill" }];
    expect(hasDuplicateAdvanceAdjustment(existing, { date: "2026-12-29", amount: 100, notes: " against bill " })).toBe(true);
    expect(hasDuplicateAdvanceAdjustment(existing, { date: "2026-12-30", amount: 100, notes: "Against bill" })).toBe(false);
    expect(hasDuplicateAdvanceAdjustment([{ ...existing[0], reversedAt: "2026-12-29T10:00:00Z" }], { date: "2026-12-29", amount: 100, notes: "Against bill" })).toBe(false);
  });
});
