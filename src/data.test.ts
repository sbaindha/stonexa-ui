import { describe, expect, it } from "vitest";
import { buildTrend, compareCell, metricValueFor, TREND_TARGET } from "./data";
import { copy } from "./copy";

describe("metricValueFor", () => {
  const slabs = [
    ["SLB-1", "Available", "10 × 5 ft"],
    ["SLB-2", "Reserved", "10 × 5 ft"],
    ["SLB-3", "Available", "8 × 4 ft"],
  ];
  it("counts available/reserved by keyword", () => {
    expect(metricValueFor("Available slabs", slabs)).toBe("2");
    expect(metricValueFor("Reserved slabs", slabs)).toBe("1");
  });
  it("sums total area from dimensions", () => {
    expect(metricValueFor("Total area (sq.ft)", slabs)).toBe("132.00");
  });
  it("order value has no numeric source in rows", () => {
    expect(metricValueFor("Order value", [["SO-1", "Confirmed"]])).toBe("—");
  });
  it("open orders counts pending-like rows", () => {
    expect(metricValueFor("Open orders", [["SO-1", "Confirmed"], ["SO-2", "Pending"]])).toBe("1");
  });
  it("receipts and payments counted separately", () => {
    const rows = [["RC-1", "Customer receipt"], ["PY-1", "Block purchase payment"]];
    expect(metricValueFor("Receipts this month", rows)).toBe("1");
    expect(metricValueFor("Payments this month", rows)).toBe("1");
  });
  it("fallback is total rows", () => {
    expect(metricValueFor("Something else", slabs)).toBe("3");
  });
});

describe("buildTrend", () => {
  it("scaleMax rounds up to nearest 1000, minimum is target", () => {
    expect(buildTrend([2050, 4820]).scaleMax).toBe(5000);
    expect(buildTrend([6000]).scaleMax).toBe(6000);
    expect(buildTrend([100]).scaleMax).toBe(TREND_TARGET);
  });
  it("points span full width and match input count", () => {
    const t = buildTrend([1000, 2000, 3000]);
    expect(t.points).toHaveLength(3);
    expect(t.points[0][0]).toBe(0);
    expect(t.points[2][0]).toBe(700);
  });
  it("line is a smooth path through the points, area closes at bottom", () => {
    const t = buildTrend([1000, 3000, 2000]);
    expect(t.line.startsWith("M0 ")).toBe(true);
    expect(t.line).toContain("C");
    expect(t.area.endsWith("L700 230 L0 230 Z")).toBe(true);
  });
  it("y labels and target line derive from scaleMax", () => {
    const t = buildTrend([4820]);
    expect(t.yLabels).toEqual(["5K", "4K", "3K", "2K", "1K", "0"]);
    expect(t.targetY).toBe(102);
  });
});

describe("compareCell", () => {
  it("numeric-aware for plain numbers", () => {
    expect(compareCell("10", "2")).toBeGreaterThan(0);
    expect(compareCell("2", "10")).toBeLessThan(0);
    expect(compareCell("5", "5")).toBe(0);
  });
  it("string compare for words and dates", () => {
    expect(compareCell("Active", "Pending")).toBeLessThan(0);
    expect(compareCell("27 Dec 2026", "26 Dec 2026")).toBeGreaterThan(0);
  });
});

describe("copy parity", () => {
  it("en and hi have identical keys", () => {
    expect(Object.keys(copy.hi).sort()).toEqual(Object.keys(copy.en).sort());
  });
});
