import { describe, expect, it } from "vitest";
import { isWithinDateRange, toDateKey } from "./tableDateRange";

describe("table date range filtering", () => {
  it("normalizes ISO and Indian date strings", () => {
    expect(toDateKey("2026-12-27")).toBe("2026-12-27");
    expect(toDateKey("27/12/2026")).toBe("2026-12-27");
    expect(toDateKey("27 Dec 2026")).toBe("2026-12-27");
  });

  it("rejects invalid or impossible dates", () => {
    expect(toDateKey("31/02/2026")).toBeNull();
    expect(toDateKey("not a date")).toBeNull();
  });

  it("includes both range boundaries", () => {
    expect(isWithinDateRange("01/12/2026", "2026-12-01", "2026-12-31")).toBe(true);
    expect(isWithinDateRange("31 Dec 2026", "2026-12-01", "2026-12-31")).toBe(true);
    expect(isWithinDateRange("01 Jan 2027", "2026-12-01", "2026-12-31")).toBe(false);
  });

  it("supports an open-ended range and includes all rows when unset", () => {
    expect(isWithinDateRange("15 Dec 2026", "2026-12-10", "")).toBe(true);
    expect(isWithinDateRange("15 Dec 2026", "", "2026-12-20")).toBe(true);
    expect(isWithinDateRange("15 Dec 2026", "", "")).toBe(true);
  });
});
