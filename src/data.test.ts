import { describe, expect, it } from "vitest";
import { journalEntryForVoucher } from "./erpTransactions";
import { applyPolishingDone, applyQcResult, qcThicknessIssue, blockCostFromBlockPurchaseDrafts, blockCostFromPurchase, buildTrend, canDo, compareCell, computeJobCost, computeYield, dispatchSlabsForQty, planSlabDispatch, ftInToFt, splitFtIn, machineProfile, nextSlabCodeFrom, COST_RATES, thicknessTolerance, thicknessWarning, slabMeasurements, slabCostInr, normalizeSlabRow, formatThickness, metricValueFor, masterConfig, moduleDemo, moduleAccountingLockReason, accountingReversalVoucherRow, navGroups, stockValuation, mergeProductionSlabInventoryRows, mergeProductionRemnantRows, TREND_TARGET, upsertRowById, yardRowFromPurchase, yardRowPreservingStatus, dispatchRowForSale, nextDispatchLr, paymentApprovalFor, ledgerRowForVoucher, billRowForPurchase, salesInvoiceVoucherRowForInvoice, voucherRowForInvoice, salesInvoiceReversalVoucherRowForInvoice, customerReceiptReversalVoucherRowForInvoice, orderRowForQuotation, applyInvoiceToGst, applyInvoiceReversalToGst, quotationRowForEnquiry, payrollVoucherRowForPayroll, payrollReversalVoucherRowForPayroll, blockCostingComputed, costReconciliationVariance, costingComputed, workerEfficiency } from "./data";
import { copy } from "./copy";
import { colHi, descriptions, metricHi } from "./components/Modules";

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


describe("Block Purchase to Block Yard costing", () => {
  it("derives block landed cost from TON rate and proportional non-GST expenses", () => {
    const drafts = [{ status: "Inwarded", rate: "10000", blocks: [{ permanentBlockId: "BLK-2026-0001", weightTon: "2" }, { permanentBlockId: "BLK-2026-0002", weightTon: "1" }], supplierBill: { freight: "300", royalty: "150", loadingExpense: "150", otherExpense: "0", gstRate: "18" } }];
    expect(blockCostFromBlockPurchaseDrafts(drafts, "BLK-2026-0001")).toBe(20400);
    expect(blockCostFromBlockPurchaseDrafts(drafts, "BLK-2026-0002")).toBe(10200);
    expect(blockCostFromBlockPurchaseDrafts(drafts, "BLK-UNKNOWN")).toBe(0);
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

describe("v0.5 flow helpers", () => {
  it("purchase received creates a yard row, other statuses do not", () => {
    expect(yardRowFromPurchase(["PO-0261", "S", "Black Galaxy blocks", "2 Blocks", "Received", "27 Dec 2026", "₹ 100"])).toEqual(["BLK-0261", "Black Galaxy", "—", "—", "Yard A · Bay 01", "Available", "S", "₹ 100"]);
    expect(yardRowFromPurchase(["PO-0262", "S", "Tan Brown blocks", "3 Blocks", "In Transit", "26 Dec 2026", "₹ 100"])).toBeNull();
  });
  it("block cost parsed from matching purchase row", () => {
    expect(blockCostFromPurchase([["PO-0261", "S", "M", "1", "Received", "d", "₹ 4,80,000"]], "BLK-0261")).toBe(480000);
    expect(blockCostFromPurchase([["PO-0261", "S", "M", "1", "Received", "d", "₹ 4,80,000"]], "BLK-9999")).toBe(0);
  });
  it("QC result maps to inventory stock status", () => {
    const rows = [["SLB-1", "G", "F", "10 × 5 ft", "18 mm", "Available"]];
    expect(applyQcResult(rows, "SLB-1", "Approved")[0][5]).toBe("Available");
    expect(applyQcResult(rows, "SLB-1", "Rejected")[0][5]).toBe("Rejected");
    expect(applyQcResult(rows, "SLB-1", "Rework")[0][5]).toBe("QC Hold");
  });
  it("polishing done only affects individual slabs", () => {
    const rows = [["SLB-1", "G", "Cutting · WIP", "10 × 5 ft", "18 mm", "Available"]];
    expect(applyPolishingDone(rows, "SLB-1")[0][2]).toBe("Polished · Rack A1");
    expect(applyPolishingDone(rows, "BATCH-024")).toEqual(rows);
  });
  it("dispatch marks available slabs until qty covered", () => {
    const rows = [["SLB-1", "G", "F", "10 × 5 ft", "18 mm", "Available"], ["SLB-2", "G", "F", "10 × 4 ft", "18 mm", "Available"], ["SLB-3", "G", "F", "8 × 4 ft", "18 mm", "Reserved"]];
    const out = dispatchSlabsForQty(rows, 60);
    expect(out.map(r => r[5])).toEqual(["Dispatched", "Dispatched", "Reserved"]);
    expect(dispatchSlabsForQty(rows, 0)).toEqual(rows);
  });
  it("upsert replaces by id or appends", () => {
    expect(upsertRowById([["A", "1"]], ["A", "2"])).toEqual([["A", "2"]]);
    expect(upsertRowById([["A", "1"]], ["B", "2"])).toEqual([["A", "1"], ["B", "2"]]);
  });
});

describe("v0.6 costing + permissions", () => {
  it("job cost sums components and derives per-sqft", () => {
    const c = computeJobCost({ blockCost: 480000, machine: "multi", totalArea: 500, polishedArea: 200, polishingAuto: false, wasteKg: 100 });
    expect(c.cutting).toBe(7000);
    expect(c.labour).toBe(3000);
    expect(c.polishing).toBe(3600);
    expect(c.consumable).toBe(2000);
    expect(c.wastage).toBe(3500);
    expect(c.total).toBe(499100);
    expect(c.perSqFt).toBeCloseTo(998.2, 1);
    expect(computeJobCost({ blockCost: 100, machine: "single", totalArea: 0, polishedArea: 0, polishingAuto: true, wasteKg: 0 }).perSqFt).toBe(0);
  });
  it("yield is produced share of produced+leftover+waste", () => {
    expect(computeYield(400, 50, 2500)).toBe(80); // waste area = 50
    expect(computeYield(0, 0, 0)).toBe(0);
  });
  it("production slab sync never deletes unrelated or dispatched stock and preserves QC/cost", () => {
    const existing = [
      ["SLB-OLD", "G", "Polished", "10 × 5 ft", "18 mm", "Available", "", "", "", "A", "Rack A1", "₹6200", "₹120"],
      ["SLB-OUT", "G", "Polished", "10 × 5 ft", "18 mm", "Dispatched"],
      ["SLB-NEW", "G", "Cutting · WIP", "8 × 4 ft", "18 mm", "QC Pending"],
    ];
    const produced = [
      ["SLB-NEW", "G", "Polished · Rack A1", "8 × 4 ft", "18 mm", "QC Pending"],
      ["SLB-ADDED", "G", "Cutting · WIP", "7 × 4 ft", "18 mm", "QC Pending"],
    ];
    const rows = mergeProductionSlabInventoryRows(existing, produced);
    expect(rows.map(row => row[0])).toEqual(["SLB-OLD", "SLB-OUT", "SLB-NEW", "SLB-ADDED"]);
    expect(rows[0][11]).toBe("₹6200");
    expect(rows[1][5]).toBe("Dispatched");
    expect(rows[2][5]).toBe("QC Pending");
  });

  it("production remnant sync only appends new remnants and never removes existing yard records", () => {
    const existing = [["REM-001", "G", "4 × 2 ft", "—", "Yard B", "Available"], ["REM-OLD", "G", "3 × 2 ft", "—", "Yard B", "Available"]];
    const rows = mergeProductionRemnantRows(existing, [["REM-001", "G", "5 × 2 ft", "—", "Yard B", "Available"], ["REM-002", "G", "2 × 2 ft", "—", "Yard B", "Available"]]);
    expect(rows.map(row => row[0])).toEqual(["REM-001", "REM-OLD", "REM-002"]);
    expect(rows[0][2]).toBe("4 × 2 ft");
  });
  it("stock valuation uses recorded slab cost and falls back to area × rate", () => {
    const rows = [["SLB-1", "G", "F", "10 × 5 ft", "18 mm", "Available"], ["SLB-2", "G", "F", "10 × 4 ft", "18 mm", "Dispatched"]];
    expect(stockValuation(rows)).toBe(6000);
    expect(stockValuation(rows, 100)).toBe(5000);
    const costed = [["SLB-3", "G", "F", "10 × 5 ft", "18 mm", "Available", "", "", "", "", "", "₹6,200", "₹124"]];
    expect(stockValuation(costed)).toBe(6200);
    expect(stockValuation([...costed, ["SLB-4", "G", "F", "5 × 4 ft", "18 mm", "QC Pending", "", "", "", "", "", "₹2,000"]])).toBe(6200);
  });
  it("permissions: delete owner-only, approve owner/supervisor, operator limited", () => {
    expect(canDo("owner", "accounting", "delete")).toBe(false);
    expect(canDo("owner", "masters", "delete")).toBe(true);
    expect(canDo("owner", "purchase", "delete")).toBe(true);
    expect(canDo("supervisor", "purchase", "delete")).toBe(false);
    expect(canDo("supervisor", "purchase", "approve")).toBe(true);
    expect(canDo("supervisor", "purchase", "add")).toBe(false);
    expect(canDo("worker", "purchase", "add")).toBe(false);
    expect(canDo("owner", "purchase", "add")).toBe(true);
    expect(canDo("worker", "polishing", "edit")).toBe(true);
    expect(canDo("worker", "polishing", "delete")).toBe(false);
    expect(canDo("worker", "edgeCutting", "view")).toBe(true);
    expect(canDo("worker", "sales", "view")).toBe(false);
    expect(canDo("supervisor", "accounting", "view")).toBe(true);
    expect(canDo("supervisor", "accounting", "edit")).toBe(false);
  });
});

describe("v0.7 UI pages", () => {
  it("every nav page has a copy label and a demo or special screen", () => {
    const special = ["dashboard", "worker", "production", "masters", "accounting", "journal", "ledger", "partyLedgers", "chartOfAccounts", "financialStatements", "reconciliation"];
    for (const g of navGroups) for (const item of g.items) {
      expect(copy.en[item.label], item.id).toBeTruthy();
      expect(special.includes(item.id) || moduleDemo[item.id], item.id).toBeTruthy();
    }
  });
  it("new metric keywords count correctly", () => {
    expect(metricValueFor("Delivered today", [["LR-1", "Delivered", "27 Dec 2026"], ["LR-2", "Pending", "27 Dec 2026"]])).toBe("1");
    expect(metricValueFor("Present today", [["A", "Present"], ["B", "On Leave"]])).toBe("1");
    expect(metricValueFor("GST payable (₹)", [["GSTR-1"]])).toBe("—");
    expect(metricValueFor("Running jobs", [["J1", "Running"], ["J2", "Queued"]])).toBe("1");
    expect(metricValueFor("Low stock items", [["A", "Low Stock"], ["B", "Available"]])).toBe("1");
    expect(metricValueFor("Quotation value", [["QT-1"]])).toBe("—");
  });
  it("slab trace tail survives QC/polish/dispatch helpers", () => {
    const rows = [["SLB-1", "G", "F", "10 × 5 ft", "18 mm", "Available", "BLK-0012", "CUT-1"]];
    expect(applyQcResult(rows, "SLB-1", "Approved")[0]).toEqual(["SLB-1", "G", "F", "10 × 5 ft", "18 mm", "Available", "BLK-0012", "CUT-1"]);
    expect(applyPolishingDone(rows, "SLB-1")[0].slice(6)).toEqual(["BLK-0012", "CUT-1"]);
    expect(dispatchSlabsForQty(rows, 10)[0].slice(6)).toEqual(["BLK-0012", "CUT-1"]);
  });
  it("product and process masters exist with Phase-2 Future hooks", () => {
    expect(masterConfig.products.seed.length).toBeGreaterThan(0);
    expect(masterConfig.products.seed.some(r => r.status === "Future")).toBe(true);
    expect(masterConfig.processes.seed.map(r => r.name)).toContain("Block Cutting");
  });
});

describe("sales invoice amount labeling", () => {
  it("clearly identifies the invoice input as taxable value before GST", () => {
    expect(moduleDemo.invoices?.columns[2]).toBe("TAXABLE AMOUNT (₹)");
  });
});

describe("copy parity", () => {
  it("en and hi have identical keys", () => {
    expect(Object.keys(copy.hi).sort()).toEqual(Object.keys(copy.en).sort());
  });
});

describe("machine profiles (v0.10)", () => {
  it("single blade: 1 blade, sequential method, MACH-001", () => {
    const p = machineProfile("single");
    expect(p.code).toBe("MACH-001");
    expect(p.blades).toBe(1);
    expect(p.method).toBe("sequential");
  });
  it("multi blade: many blades, multiple method, spacing configured", () => {
    const p = machineProfile("multi");
    expect(p.blades).toBeGreaterThan(1);
    expect(p.method).toBe("multiple");
    expect(p.spacing).not.toBe("—");
  });
  it("machine master seeds include two Block Cutting machines", () => {
    expect(masterConfig.machines.seed.filter(r => r.category === "Block Cutting")).toHaveLength(2);
  });
});

describe("slab measurement ft/in (v0.11)", () => {
  it("converts feet+inches to decimal feet", () => {
    expect(ftInToFt(10, 2)).toBe(10.17);
    expect(ftInToFt(5, 0)).toBe(5);
    expect(ftInToFt(9, 14)).toBe(10.17);
  });
  it("example slab areas match spec calculation", () => {
    const area = (l: [number, number], w: [number, number]) => Math.round(ftInToFt(l[0], l[1]) * ftInToFt(w[0], w[1]) * 100) / 100;
    expect(area([10, 2], [5, 1])).toBe(51.66);
    expect(area([10, 1], [5, 0])).toBe(50.4);
  });
  it("production orders demo covers lifecycle statuses", () => {
    const rows = moduleDemo.productionOrders?.rows ?? [];
    expect(rows.length).toBeGreaterThan(0);
    const statuses = rows.map(r => r[12]);
    expect(statuses).toContain("Draft");
    expect(statuses).toContain("In Progress");
    expect(statuses).toContain("Completed");
  });
});

describe("thickness master + tolerance (v0.12)", () => {
  it("warning only when actual exceeds nominal tolerance", () => {
    expect(thicknessWarning(18, 18.3, 0.5)).toBe(false);
    expect(thicknessWarning(18, 19, 0.5)).toBe(true);
    expect(thicknessWarning(NaN, 18, 0.5)).toBe(false);
  });
  it("tolerance lookup falls back to 0.5 for unknown nominal", () => {
    expect(thicknessTolerance("18")).toBe(0.5);
    expect(thicknessTolerance("999")).toBe(0.5);
  });
  it("thickness master has Active seeds and an Inactive example", () => {
    const seed = masterConfig.thicknesses.seed;
    expect(seed.filter(r => r.status === "Active").length).toBeGreaterThanOrEqual(4);
    expect(seed.some(r => r.status === "Inactive")).toBe(true);
  });
  it("stock movements demo covers the full chain to Finished Stock", () => {
    const rows = moduleDemo.stockMovements?.rows ?? [];
    const tos = rows.map(r => r[4]);
    expect(tos).toContain("Block Yard");
    expect(tos).toContain("Finished Stock");
    expect(tos).toContain("Customer");
  });
});

describe("slab + job costing (v0.13)", () => {
  it("slab inventory carries total cost and rate per sq.ft", () => {
    const cols = moduleDemo.slabInventory?.columns ?? [];
    expect(cols).toContain("COST (₹)");
    expect(cols).toContain("RATE (₹/SQ.FT)");
  });
  it("costing components sum to production cost (no double count)", () => {
    const num = (v: string) => parseInt(v.replace(/[^0-9]/g, ""), 10);
    for (const r of moduleDemo.costing?.rows ?? []) {
      expect(num(r[2]) + num(r[3]) + num(r[4])).toBe(num(r[5]));
    }
  });
});

describe("acceptance criteria Part 7 (v0.14)", () => {
  it("single blade sequential vs multi blade multiple outputs", () => {
    expect(machineProfile("single").method).toBe("sequential");
    expect(machineProfile("multi").method).toBe("multiple");
    const plans = (moduleDemo.productionOrders?.rows ?? []).map(r => r[7]);
    expect(plans).toContain("Sequential");
    expect(plans).toContain("Multiple");
  });
  it("single and multiple slab entry get unique ids", () => {
    expect(nextSlabCodeFrom([])).toBe("SLB-2026-001");
    const codes = ["SLB-2026-001", "SLB-2026-003"];
    const next = nextSlabCodeFrom(codes);
    expect(next).toBe("SLB-2026-004");
    expect(codes).not.toContain(next);
  });
  it("configured thickness accepted, out-of-tolerance warned", () => {
    expect(masterConfig.thicknesses.seed.filter(r => r.status === "Active").map(r => String(r.nominal))).toContain("20");
    expect(machineProfile("multi").thicknesses).toContain("20");
    expect(thicknessWarning(20, 20.4, thicknessTolerance("20"))).toBe(false);
    expect(thicknessWarning(20, 21.5, thicknessTolerance("20"))).toBe(true);
  });
  it("manual polishing costs labour, automatic costs machine time", () => {
    const base = { blockCost: 0, machine: "single", totalArea: 100, polishedArea: 100, wasteKg: 0 };
    expect(computeJobCost({ ...base, polishingAuto: false }).polishing).toBe(100 * COST_RATES.polishingManual);
    expect(computeJobCost({ ...base, polishingAuto: true }).polishing).toBe(100 * COST_RATES.polishingAuto);
    const types = (moduleDemo.polishing?.rows ?? []).map(r => r[2]);
    expect(types).toContain("Manual");
    expect(types).toContain("Automatic");
  });
  it("each slab area and cost rate match its measurement", () => {
    for (const r of moduleDemo.slabInventory?.rows ?? []) {
      const nums = (r[3] ?? "").match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
      const area = nums[0] * nums[1];
      const cost = parseInt((r[11] ?? "").replace(/[^0-9]/g, ""), 10);
      const rate = parseInt((r[12] ?? "").replace(/[^0-9]/g, ""), 10);
      expect(Math.round(cost / area)).toBe(rate);
    }
  });
  it("rework and rejection stay out of saleable stock; sales reduce stock", () => {
    const rows = [["SLB-1","G","F","10 × 5 ft","18 mm","Available","BLK-1","B1"],["SLB-2","G","F","10 × 5 ft","18 mm","Available","BLK-1","B1"],["SLB-3","G","F","10 × 5 ft","18 mm","Available","BLK-1","B1"]];
    expect(applyQcResult(rows, "SLB-1", "Rework")[0][5]).toBe("QC Hold");
    expect(applyQcResult(rows, "SLB-2", "Rejected")[1][5]).toBe("Rejected");
    expect(stockValuation(applyQcResult(rows, "SLB-1", "Rework"))).toBe(100 * 120);
    expect(dispatchSlabsForQty(rows, 50).filter(r => r[5] === "Dispatched")).toHaveLength(1);
  });
  it("partial consumption leaves remnant stock of the same block", () => {
    const rem = moduleDemo.remnants?.rows ?? [];
    expect(rem.some(r => r[1] === "BLK-0012" && r[5] === "Remnant")).toBe(true);
    expect(metricValueFor("Scrap entries", rem)).toBe("1");
  });
  it("cost reconciliation matches allocated cost", () => {
    const n = (v: string) => parseInt(v.replace(/[^0-9]/g, ""), 10);
    for (const r of moduleDemo.costReconciliation?.rows ?? []) {
      if (r[5] === "Reconciled") { expect(n(r[2])).toBe(n(r[3])); expect(n(r[4])).toBe(0); }
    }
    expect(metricValueFor("Variance (₹)", moduleDemo.costReconciliation?.rows ?? [])).toBe("₹2,300");
  });
  it("rate master seeds match COST_RATES used in costing", () => {
    const rate = (name: string) => parseInt(String(masterConfig.rates.seed.find(r => r.name === name)?.rate ?? "").replace(/[^0-9]/g, ""), 10);
    expect(rate("Single Blade Cutting")).toBe(COST_RATES.cuttingSingle);
    expect(rate("Multi Blade Cutting")).toBe(COST_RATES.cuttingMulti);
    expect(rate("Labour")).toBe(COST_RATES.labour);
    expect(rate("Manual Polishing")).toBe(COST_RATES.polishingManual);
    expect(rate("Automatic Polishing")).toBe(COST_RATES.polishingAuto);
  });
});

describe("production architecture Part 8 (v0.15)", () => {
  it("slab measurements: area, volume cft, weight", () => {
    const m = slabMeasurements(10.17, 5.08, 20);
    expect(m.area).toBe(51.66);
    expect(m.volumeCft).toBe(3.39);
    expect(m.weightKg).toBeCloseTo(259.2, 1);
  });
  it("thickness display mm and cm (recorded value stays mm)", () => {
    expect(formatThickness(18, "mm")).toBe("18 mm");
    expect(formatThickness(18, "cm")).toBe("1.8 cm");
    expect(formatThickness(20, "cm")).toBe("2 cm");
  });
  it("slab inventory VOLUME/WEIGHT match measurements", () => {
    const inv = moduleDemo.slabInventory!;
    expect(inv.columns).toContain("VOLUME (CFT)");
    expect(inv.columns).toContain("WEIGHT (KG)");
    for (const r of inv.rows) {
      const [l, w] = r[3].split("×").map(x => parseFloat(x));
      const t = parseFloat(r[4]);
      const m = slabMeasurements(l, w, t);
      expect(m.volumeCft.toFixed(2)).toBe(r[13]);
      expect(String(Math.round(m.weightKg)) + " kg").toBe(r[14]);
    }
  });
  it("production orders supervisor+remarks; cutting plan/entry shapes and sums", () => {
    const po = moduleDemo.productionOrders!;
    expect(po.columns).toContain("SUPERVISOR");
    expect(po.columns).toContain("REMARKS");
    for (const r of po.rows) expect(r.length).toBe(po.columns.length);
    const cp = moduleDemo.cuttingPlan!;
    const ce = moduleDemo.cuttingEntry!;
    for (const r of cp.rows) expect(r.length).toBe(cp.columns.length);
    for (const r of ce.rows) expect(r.length).toBe(ce.columns.length);
    expect(metricValueFor("Expected output (sq.ft)", cp.rows)).toBe("730");
    expect(metricValueFor("Expected waste (kg)", cp.rows)).toBe("149");
  });
  it("QR trace fields present on SLB-0421 seed", () => {
    const row = (moduleDemo.slabInventory?.rows ?? []).find(r => r[0] === "SLB-0421")!;
    expect(row[6]).toBe("BLK-0012");
    expect(row[7]).toBe("CUT-2026-0141");
    expect(row[12]).toBe("₹111");
    expect(row[9]).toBe("A");
    expect(row[10]).toBe("Row-A · Rack A1");
  });
});

describe("polishing + QC detail Part 9 (v0.16)", () => {
  it("polishing order lifecycle incl. separate rework row", () => {
    const p = moduleDemo.polishing!;
    expect(p.columns).toContain("FINISH");
    expect(p.columns).toContain("LABOUR COST (₹)");
    expect(p.columns).toContain("MACHINE COST (₹)");
    expect(p.columns).toContain("REMARKS");
    for (const r of p.rows) expect(r.length).toBe(p.columns.length);
    const si = p.columns.indexOf("STATUS");
    const statuses = p.rows.map(r => r[si]);
    expect(statuses).toContain("Pending");
    expect(statuses).toContain("In Progress");
    expect(statuses).toContain("Passed");
    expect(statuses).toContain("Rework Required");
  });
  it("manual polishing costs labour only, automatic costs machine time", () => {
    const p = moduleDemo.polishing!;
    const num = (s: string) => parseFloat(s.replace(/[^0-9.]/g, "")) || 0;
    const ti = p.columns.indexOf("POLISHING TYPE");
    const li = p.columns.indexOf("LABOUR COST (₹)");
    const mi = p.columns.indexOf("MACHINE COST (₹)");
    for (const r of p.rows) {
      if (r[ti] === "Manual") { expect(num(r[li])).toBeGreaterThan(0); expect(num(r[mi])).toBe(0); }
      if (r[ti] === "Automatic") { expect(num(r[mi])).toBeGreaterThan(0); }
    }
  });
  it("QC parameters recorded per slab, final decision counts", () => {
    const q = moduleDemo.quality!;
    expect(q.columns).toContain("SURFACE QUALITY");
    expect(q.columns).toContain("CRACK");
    expect(q.columns).toContain("POLISH QUALITY");
    expect(q.columns).toContain("EDGE CONDITION");
    expect(q.columns).toContain("ACTUAL THICKNESS");
    for (const r of q.rows) expect(r.length).toBe(q.columns.length);
    const ri = q.columns.indexOf("RESULT");
    const results = q.rows.map(r => r[ri]);
    expect(results).toContain("Passed");
    expect(results).toContain("Rework");
    expect(results).toContain("Pending");
    expect(metricValueFor("Passed slabs", q.rows)).toBe("2");
  });
});
describe("inventory + block costing Part 10 (v0.17)", () => {
  it("block costing components add to total cost", () => {
    const b = moduleDemo.blockCosting!;
    expect(b.columns).toContain("FREIGHT (₹)");
    expect(b.columns).toContain("TOTAL COST (₹)");
    const n = (v: string) => parseInt(v.replace(/[^0-9]/g, ""), 10);
    for (const r of b.rows) {
      expect(r.length).toBe(b.columns.length);
      let sum = 0; for (let i = 1; i <= 7; i++) sum += n(r[i]);
      expect(sum).toBe(n(r[8]));
    }
    expect(metricValueFor("Total cost (₹)", b.rows)).toBe("₹3,94,800");
    expect(metricValueFor("Avg block cost/sq.ft", b.rows)).toBe("₹346");
  });
  it("stock transfer locations and approval counts", () => {
    const s = moduleDemo.stockTransfer!;
    expect(s.columns).toContain("FROM LOCATION");
    expect(s.columns).toContain("TO LOCATION");
    for (const r of s.rows) expect(r.length).toBe(s.columns.length);
    expect(metricValueFor("Pending transfers", s.rows)).toBe("1");
    expect(metricValueFor("Approved transfers", s.rows)).toBe("2");
    expect(metricValueFor("Total transfers", s.rows)).toBe("3");
  });
  it("cost head master covers all Part 10 cost heads", () => {
    const seed = masterConfig.costHeads.seed;
    expect(seed).toHaveLength(13);
    const names = seed.map(r => String(r.name));
    expect(names).toContain("Freight");
    expect(names).toContain("Water");
    expect(names).toContain("Rework");
    expect(String(seed[12].code)).toBe("CH-013");
  });
  it("cut-to-size future products and slab lifecycle statuses", () => {
    const c = moduleDemo.cutToSize!;
    for (const r of c.rows) { expect(r.length).toBe(c.columns.length); expect(r[6]).toBe("Future"); }
    expect(metricValueFor("Future products", c.rows)).toBe("3");
    const fin = (moduleDemo.finishedSlabs?.rows ?? []).map(r => r[6]);
    expect(fin).toContain("Available for Sale");
    const unp = (moduleDemo.unpolishedStock?.rows ?? []).map(r => r[6]);
    expect(unp).toContain("Pending Polishing");
  });
});
describe("role-wise navigation matrix (v0.18)", () => {
  it("nav visibility matches Owner/Supervisor/Operator matrix", () => {
    const flat = navGroups.flatMap(g => g.items);
    const roles = (id: string) => [...(flat.find(i => i.id === id)?.roles ?? [])].sort().join(",");
    expect(roles("dashboard")).toBe("owner,supervisor");
    expect(roles("worker")).toBe("owner,supervisor,worker");
    expect(roles("production")).toBe("owner,supervisor,worker");
    expect(roles("masters")).toBe("owner");
    expect(roles("purchase")).toBe("owner,supervisor");
    expect(roles("blockYard")).toBe("owner,supervisor");
    expect(roles("polishing")).toBe("owner,supervisor,worker");
    expect(roles("slabInventory")).toBe("owner,supervisor");
    expect(roles("quality")).toBe("owner,supervisor");
    expect(roles("sales")).toBe("owner");
    expect(roles("dispatch")).toBe("owner");
    expect(roles("accounting")).toBe("owner");
    expect(roles("reports")).toBe("owner,supervisor");
    expect(roles("maintenance")).toBe("owner,supervisor");
    expect(roles("users")).toBe("owner");
    expect(roles("settings")).toBe("owner");
  });
});
describe("module screen completeness (v0.19)", () => {
  it("supplier bills shape and counts", () => {
    const b = moduleDemo.supplierBills!;
    expect(b.columns).toContain("GST (₹)");
    for (const r of b.rows) expect(r.length).toBe(b.columns.length);
    expect(metricValueFor("Pending bills", b.rows)).toBe("1");
    expect(metricValueFor("Paid bills", b.rows)).toBe("2");
  });
  it("worker performance shift counts", () => {
    const w = moduleDemo.workerPerformance!;
    for (const r of w.rows) expect(r.length).toBe(w.columns.length);
    expect(metricValueFor("Shift A workers", w.rows)).toBe("2");
    expect(metricValueFor("Active workers", w.rows)).toBe("3");
  });
  it("branch setup counts", () => {
    const b = moduleDemo.branches!;
    for (const r of b.rows) expect(r.length).toBe(b.columns.length);
    expect(metricValueFor("Pending setup", b.rows)).toBe("1");
    expect(metricValueFor("Active branches", b.rows)).toBe("2");
  });
  it("production batches and sales report row", () => {
    const b = moduleDemo.productionBatches!;
    for (const r of b.rows) expect(r.length).toBe(b.columns.length);
    expect(metricValueFor("Running batches", b.rows)).toBe("1");
    expect(metricValueFor("Completed batches", b.rows)).toBe("1");
    expect((moduleDemo.reports?.rows ?? []).some(r => r[1] === "Sales performance")).toBe(true);
  });
});

describe("per-slab cost (v0.20)", () => {
  it("slabCostInr multiplies area by demo rate 120", () => {
    expect(slabCostInr(51)).toBe(6120);
    expect(slabCostInr(49)).toBe(5880);
    expect(slabCostInr(55.08, 111)).toBe(6114);
  });
  it("slabCostInr guards invalid area", () => {
    expect(slabCostInr(0)).toBe(0);
    expect(slabCostInr(Number.NaN)).toBe(0);
  });
  it("inventory seed cost = area x rate for rate-120 rows", () => {
    const num = (v: string) => parseInt(v.replace(/[^0-9]/g, ""), 10);
    const rows = moduleDemo.slabInventory?.rows ?? [];
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      if (r[12] !== "₹120") continue;
      const [l, w] = r[3].split("×").map(x => parseFloat(x));
      expect(slabCostInr(l * w, 120)).toBe(num(r[11]));
    }
  });
});

describe("block yard pattern (v0.21)", () => {
  it("blockYard has SUPPLIER + COST (₹) columns and full rows", () => {
    const m = moduleDemo.blockYard;
    expect(m?.columns).toContain("SUPPLIER");
    expect(m?.columns).toContain("COST (₹)");
    for (const r of m?.rows ?? []) expect(r.length).toBe(m?.columns.length);
  });
  it("block seeds carry supplier and landed cost", () => {
    const num = (v: string) => parseInt(v.replace(/[^0-9]/g, ""), 10);
    const rows = moduleDemo.blockYard?.rows ?? [];
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) { expect(r[6].length).toBeGreaterThan(0); expect(num(r[7])).toBeGreaterThan(0); }
    expect(num(rows.find(r => r[0] === "BLK-0012")?.[7] ?? "")).toBe(480000);
  });
});

describe("module pattern polish (v0.22)", () => {
  it("accounting/reports/costing/blockCosting have STATUS column with full rows", () => {
    for (const key of ["accounting", "reports", "costing", "blockCosting"] as const) {
      const m = moduleDemo[key];
      expect(m?.columns).toContain("STATUS");
      for (const r of m?.rows ?? []) expect(r.length).toBe(m?.columns.length);
    }
  });
  it("avg block cost metric still reads last rupee cell with STATUS appended", () => {
    expect(metricValueFor("Avg block cost/sq.ft", moduleDemo.blockCosting?.rows ?? [])).toBe("₹346");
  });
});

describe("slab edit helpers (v0.23)", () => {
  it("splitFtIn converts decimal feet back to feet+inches", () => {
    expect(splitFtIn(10.17)).toEqual([10, 2]);
    expect(splitFtIn(5.08)).toEqual([5, 1]);
    expect(splitFtIn(10.5)).toEqual([10, 6]);
    expect(splitFtIn(0)).toEqual([0, 0]);
    expect(splitFtIn(Number.NaN)).toEqual([0, 0]);
  });
});

describe("slab inventory deep-check (v0.24)", () => {
  it("applyQcResult maps Passed/Rework/Rejected to slab stock status", () => {
    const row = ["SLB-0421","Black Galaxy","Cutting · WIP","10.2 × 5.4 ft","18 mm","QC Hold","BLK-0012","CUT-2026-0141","Manual","A","Row-A · Rack A1","₹6,120","₹111","3.25","249 kg"];
    expect(applyQcResult([row], "SLB-0421", "Passed")[0][5]).toBe("Available");
    expect(applyQcResult([row], "SLB-0421", "Rework")[0][5]).toBe("QC Hold");
    expect(applyQcResult([row], "SLB-0421", "Rejected")[0][5]).toBe("Rejected");
    expect(applyQcResult([row], "SLB-0421", "Passed")[0].length).toBe(15);
  });
  it("normalizeSlabRow recomputes volume/weight/cost and pads short rows", () => {
    const out = normalizeSlabRow(["SLB-9999","Black Galaxy","Cutting · WIP","10 × 6 ft","20 mm","Available","BLK-0012","CUT-1","Manual","A","Row-A","₹0","₹120"]);
    expect(out[13]).toBe("3.94");
    expect(out[14]).toBe("301 kg");
    expect(out[11]).toBe("₹7,200");
    const short = normalizeSlabRow(["SLB-1","G","F","10 × 5 ft","18 mm","Available"]);
    expect(short.length).toBe(15);
    const manuallyCosted = normalizeSlabRow(["SLB-2","G","Mirror Gloss","10 × 5 ft","18 mm","QC Pending","","","","A","Rack B1","₹6,200"]);
    expect(manuallyCosted[11]).toBe("₹6,200");
    expect(Number(manuallyCosted[12].replace(/[^0-9.]/g, ""))).toBeGreaterThan(0);
  });
});

describe("quality deep-check (v0.25)", () => {
  const slabRow = (status: string) => ["SLB-0421", "Black Galaxy", "Polished · Rack A1", "10.2 × 5.4 ft", "18 mm", status, "BLK-0012", "CUT-2026-0141", "Manual", "B", "Row-A · Rack A1", "₹6,120", "₹111", "3.25", "249 kg"];
  it("applyQcResult: Pending leaves stock unchanged, Dispatched is never rewritten", () => {
    const rows = [slabRow("Available")];
    expect(applyQcResult(rows, "SLB-0421", "Pending")).toEqual(rows);
    const out = applyQcResult([slabRow("Dispatched")], "SLB-0421", "Passed");
    expect(out[0][5]).toBe("Dispatched");
  });
  it("applyQcResult: Passed syncs grade into inventory GRADE", () => {
    const out = applyQcResult([slabRow("QC Hold")], "SLB-0421", "Passed", "A");
    expect(out[0][5]).toBe("Available");
    expect(out[0][9]).toBe("A");
    expect(out[0].length).toBe(15);
  });
  it("qcThicknessIssue flags out-of-tolerance actual vs slab nominal", () => {
    const inv = [slabRow("Available")];
    const qc = (actual: string) => ["QC-1", "SLB-0421", "x", "Amit", "Passed", "27 Dec 2026", "Pass", "No", "A", "No", actual, "10.2 × 5.4 ft", "A", "Pass"];
    expect(qcThicknessIssue(qc("19.5 mm"), inv)).toBe(true);
    expect(qcThicknessIssue(qc("18.2 mm"), inv)).toBe(false);
    expect(qcThicknessIssue(qc("—"), inv)).toBe(false);
  });
  it("quality metrics count seeds (today 4, passed 2, pending incl rework 2)", () => {
    const rows = moduleDemo.quality?.rows ?? [];
    expect(metricValueFor("Inspections today", rows)).toBe("4");
    expect(metricValueFor("Passed slabs", rows)).toBe("2");
    expect(metricValueFor("QC pending", rows)).toBe("2");
  });
});

describe("polishing deep-check (v0.26)", () => {
  const invRows = () => (moduleDemo.slabInventory?.rows ?? []).map(r => [...r]);
  it("marks FINISH Polished on exact SLB ref", () => {
    const out = applyPolishingDone(invRows(), "SLB-0422");
    expect(out.find(r => r[0] === "SLB-0422")?.[2]).toBe("Polished · Rack A1");
  });
  it("extracts SLB id from POL-0112 rework ref", () => {
    const out = applyPolishingDone(invRows(), "BATCH-026 · 2 slabs (SLB-0422)");
    expect(out.find(r => r[0] === "SLB-0422")?.[2]).toBe("Polished · Rack A1");
    expect(out.find(r => r[0] === "SLB-0423")?.[2]).toBe("Polished · Rack B1");
  });
  it("batch-only ref without SLB id is a no-op", () => {
    const rows = invRows();
    expect(applyPolishingDone(rows, "BATCH-024 · 8 slabs")).toEqual(rows);
  });
});

describe("hindi coverage (v0.27)", () => {
  it("every moduleDemo metric has a Hindi label", () => {
    for (const m of Object.values(moduleDemo)) {
      if (!m) continue;
      for (const label of m.metrics) expect(metricHi[label], label).toBeTruthy();
    }
  });
  it("every column has a Hindi label and every page a description", () => {
    for (const [page, m] of Object.entries(moduleDemo)) {
      expect(Object.keys(descriptions), page).toContain(page);
      if (!m) continue;
      for (const c of m.columns) expect(colHi[c], c).toBeTruthy();
    }
  });
});

describe("purchase deep-check (v0.29)", () => {
  const yr = ["BLK-0262", "Tan Brown", "—", "—", "Yard A · Bay 01", "Available", "Rajasthan Stone Co.", "₹ 3,60,000"];
  it("preserves live yard status and keeps supplier+cost cells", () => {
    const out = yardRowPreservingStatus(yr, ["BLK-0262", "Tan Brown", "9 × 5 × 4.5", "6.1 MT", "Yard A · Bay 04", "Reserved", "Old Supplier", "₹ 1"]);
    expect(out).toEqual(["BLK-0262", "Tan Brown", "—", "—", "Yard A · Bay 01", "Reserved", "Rajasthan Stone Co.", "₹ 3,60,000"]);
    expect(out.length).toBe(8);
  });
  it("replaces fully when existing block is Available or missing", () => {
    expect(yardRowPreservingStatus(yr, ["BLK-0262", "Tan Brown", "9 × 5 × 4.5", "6.1 MT", "Yard A · Bay 04", "Available", "Old Supplier", "₹ 1"])).toEqual(yr);
    expect(yardRowPreservingStatus(yr, undefined)).toEqual(yr);
  });
});

describe("sales deep-check (v0.30)", () => {
  it("dispatchSlabsForQty flips Available slabs only, Reserved untouched", () => {
    const rows = [["SLB-0421","Black Galaxy","C","10.2 × 5.4 ft","18 mm","Available","BLK-0012","CUT-1"],["SLB-0422","Black Galaxy","F","10.0 × 5.1 ft","20 mm","Reserved","BLK-0015","CUT-2"],["SLB-0423","Tan Brown","P","9.8 × 5.0 ft","18 mm","Available","BLK-0018","CUT-3"]];
    const out = dispatchSlabsForQty(rows, 420);
    expect(out[0][5]).toBe("Dispatched");
    expect(out[1][5]).toBe("Reserved");
    expect(out[2][5]).toBe("Dispatched");
  });
  it("re-dispatch is a no-op when no Available slabs remain", () => {
    const rows = [["SLB-0421","Black Galaxy","C","10.2 × 5.4 ft","18 mm","Available","BLK-0012","CUT-1"],["SLB-0423","Tan Brown","P","9.8 × 5.0 ft","18 mm","Available","BLK-0018","CUT-3"]];
    const once = dispatchSlabsForQty(rows, 420);
    expect(dispatchSlabsForQty(once, 420)).toEqual(once);
  });
  it("plans dispatch only when whole-slab stock covers the order and cost is known", () => {
    const rows = [
      ["SLB-1","Black Galaxy","Polished","10.2 × 5.4 ft","18 mm","Available","","","","","", "₹6,120","₹111"],
      ["SLB-2","Tan Brown","Polished","9.8 × 5.0 ft","18 mm","Available","","","","","", "₹5,880","₹120"],
      ["SLB-3","Reserved","Polished","10 × 5 ft","18 mm","Reserved","","","","","", "₹5,000","₹100"],
    ];
    const plan = planSlabDispatch(rows, 50);
    expect(plan).toMatchObject({ valid: true, area: 55.08, cost: 6120, slabIds: ["SLB-1"] });
    expect(plan.nextRows[0][5]).toBe("Dispatched");
    expect(plan.nextRows[1][5]).toBe("Available");
    expect(planSlabDispatch(rows, 120)).toMatchObject({ valid: false, reason: "insufficient-stock", nextRows: rows });
    expect(planSlabDispatch([["SLB-4","No cost","Polished","10 × 5 ft","18 mm","Available"]], 10)).toMatchObject({ valid: false, reason: "missing-cost" });
    expect(planSlabDispatch(rows, 0)).toMatchObject({ valid: false, reason: "invalid-quantity" });
  });
});

describe("dispatch deep-check (v0.31)", () => {
  const seeds = moduleDemo.dispatch?.rows ?? [];
  it("nextDispatchLr continues after seeds and defaults on empty", () => {
    expect(nextDispatchLr(seeds)).toBe("LR-8114");
    expect(nextDispatchLr([])).toBe("LR-8111");
  });
  it("dispatchRowForSale creates a Pending row and dedupes pending customers", () => {
    expect(dispatchRowForSale(seeds, "Shree Marbles", "27 Dec 2026")).toEqual(["LR-8114", "Shree Marbles", "—", "—", "Pending", "27 Dec 2026"]);
    expect(dispatchRowForSale(seeds, "Royal Buildmart", "27 Dec 2026")).toBeNull();
    expect(dispatchRowForSale(seeds, "Arihant Stones", "28 Dec 2026")).toEqual(["LR-8114", "Arihant Stones", "—", "—", "Pending", "28 Dec 2026"]);
  });
});

describe("accounting deep-check (v0.32)", () => {
  it("payment over 1L needs approval; receipt over 1L does not", () => {
    expect(paymentApprovalFor(["PY-0064", "Shree Granite Suppliers", "Block purchase payment", "₹ 1,80,000", "NEFT", "26 Dec 2026", "Posted"])).toEqual({ type: "Payment approval", entity: "PY-0064", detail: "₹ 1,80,000" });
    expect(paymentApprovalFor(["RC-0081", "Shree Marbles", "Customer receipt", "₹ 2,45,000", "Bank transfer", "27 Dec 2026", "Posted"])).toBeNull();
  });
  it("expense over 1L also needs approval; small payment and exact 1L do not", () => {
    expect(paymentApprovalFor(["EX-9999", "Electricity", "Factory utility expense", "₹ 5,00,000", "UPI", "27 Dec 2026", "Posted"])?.entity).toBe("EX-9999");
    expect(paymentApprovalFor(["PY-9998", "Supplier", "Block purchase payment", "₹ 32,500", "NEFT", "27 Dec 2026", "Posted"])).toBeNull();
    expect(paymentApprovalFor(["PY-9997", "Supplier", "Block purchase payment", "₹ 1,00,000", "NEFT", "27 Dec 2026", "Posted"])).toBeNull();
  });
});

describe("ledger deep-check (frontend ledger integrity)", () => {
  it("customer receipt credits the debtor and reduces receivable balance", () => {
    const seeds = (moduleDemo.ledger?.rows ?? []).map(r => [...r]);
    const row = ledgerRowForVoucher(seeds, ['RC-NEW-1', 'Shree Marbles', 'Customer receipt', '₹ 2,45,000', 'Bank transfer', '27 Dec 2026', 'Posted']);
    expect(row?.[2]).toBe("—");
    expect(row?.[3]).toBe("₹2,45,000.00");
    expect(row?.[4]).toBe("₹2,59,000.00");
  });
  it("supplier payment debits the creditor and reduces payable balance", () => {
    const seeds = (moduleDemo.ledger?.rows ?? []).map(r => [...r]);
    const row = ledgerRowForVoucher(seeds, ['PY-NEW-1', 'Shree Granite Suppliers', 'Block purchase payment', '₹ 1,80,000', 'NEFT', '26 Dec 2026', 'Posted']);
    expect(row?.[2]).toBe("₹1,80,000.00");
    expect(row?.[3]).toBe("—");
    expect(row?.[4]).toBe("₹3,00,000.00");
  });
  it("expense voucher debits expense and dedupes by voucher reference", () => {
    const seeds = (moduleDemo.ledger?.rows ?? []).map(r => [...r]);
    const voucher = ['EX-NEW-1', 'Electricity', 'Factory utility expense', '₹ 32,500', 'UPI', '26 Dec 2026', 'Posted'];
    const row = ledgerRowForVoucher(seeds, voucher);
    expect(row?.[2]).toBe("₹32,500.00");
    expect(row?.[3]).toBe("—");
    expect(row?.[4]).toBe("₹65,000.00");
    expect(ledgerRowForVoucher([...seeds, row as string[]], voucher)).toBeNull();
  });
  it("reversal offsets the original creditor payment", () => {
    const seed = (moduleDemo.ledger?.rows ?? []).map(r => [...r]);
    const payment = ledgerRowForVoucher(seed, ['PY-NEW-2', 'Shree Granite Suppliers', 'Block purchase payment PAY-1', '₹ 50,000', 'Cash', '27 Dec 2026', 'Posted']);
    const reversed = ledgerRowForVoucher([...seed, payment as string[]], ['RV-NEW-2', 'Shree Granite Suppliers', 'Reversal of Block purchase payment PAY-1', '₹ 50,000', 'Reversal', '27 Dec 2026', 'Posted']);
    expect(payment?.[2]).toBe("₹50,000.00");
    expect(reversed?.[3]).toBe("₹50,000.00");
    expect(reversed?.[4]).toBe("₹4,80,000.00");
  });
});

describe('supplier bills deep-check (v0.34)', () => {
  const seedBills = () => (moduleDemo.supplierBills?.rows ?? []).map(r => [...r]);
  it('creates next BILL row for a Received PO with 18% GST', () => {
    expect(billRowForPurchase(seedBills(), ['PO-0269', 'New Supplier', 'Black Galaxy blocks', '1 Block', 'Received', '27 Dec 2026', '₹ 2,00,000'])).toEqual(['BILL-304', 'New Supplier', 'PO-0269', '27 Dec 2026', '₹2,00,000', '₹36,000', 'Pending']);
  });
  it('dedupes by PO NUMBER', () => {
    expect(billRowForPurchase(seedBills(), ['PO-0261', 'Shree Granite Suppliers', 'Black Galaxy blocks', '2 Blocks', 'Received', '27 Dec 2026', '₹ 4,80,000'])).toBeNull();
  });
});

describe('invoices deep-check (v0.35)', () => {
  const seedAcc = () => (moduleDemo.accounting?.rows ?? []).map(r => [...r]);
  it('creates next RC receipt voucher for a Paid invoice', () => {
    expect(voucherRowForInvoice(seedAcc(), ['INV-5014', 'Royal Buildmart', '₹ 2,16,000', 'Paid', '27 Dec 2026', '08 Jan 2027'])).toEqual(['RC-0082', 'Royal Buildmart', 'Customer receipt for INV-5014', '₹2,41,920', 'Bank transfer', '27 Dec 2026', 'Posted']);
  });
  it('dedupes same party + receipt + amount', () => {
    expect(voucherRowForInvoice(seedAcc(), ['INV-5099', 'Shree Marbles', '₹ 2,45,000', 'Paid', '27 Dec 2026', '30 Dec 2026'])).toBeNull();
  });
  it('creates a separate sales invoice voucher before any customer receipt', () => {
    const invoice = ['INV-5098', 'Arihant Stones', '₹ 3,12,000', 'Issued', '27 Dec 2026', '05 Jan 2027'];
    const voucher = salesInvoiceVoucherRowForInvoice(seedAcc(), invoice);
    expect(voucher?.[0]).toMatch(/^SI-/);
    expect(voucher?.[2]).toBe('Sales invoice INV-5098');
    expect(voucher?.[1]).toBe('Arihant Stones');
    expect(salesInvoiceVoucherRowForInvoice([...(seedAcc()), voucher!], invoice)).toBeNull();
  });
  it('aggregates GST when an existing Pending invoice is first issued, exactly once', () => {
    const pending = ['INV-7012', 'ABC Stones', '₹ 10,000', 'Pending', '31 Dec 2026', '15 Jan 2027', '18'];
    const issued = [...pending];
    issued[3] = 'Issued';
    const voucher = salesInvoiceVoucherRowForInvoice([], issued);
    expect(voucher?.[2]).toBe('Sales invoice INV-7012');
    const gstAfterFirstPosting = applyInvoiceToGst([], issued);
    expect(gstAfterFirstPosting[0]).toEqual(['GSTR-1', 'Dec 2026', '₹10,000', '₹1,800', 'Pending', '11 Jan 2027']);
    // A second save finds the existing voucher, so the caller must not aggregate again.
    expect(salesInvoiceVoucherRowForInvoice([voucher!], issued)).toBeNull();
  });
  it('posts invoice receivable/revenue separately from cash receipt', () => {
    const invoice = salesInvoiceVoucherRowForInvoice([], ['INV-7001', 'ABC Stones', '₹ 10,000', 'Issued', '31 Dec 2026', '15 Jan 2027']);
    const receipt = voucherRowForInvoice(invoice ? [invoice] : [], ['INV-7001', 'ABC Stones', '₹ 10,000', 'Paid', '31 Dec 2026', '15 Jan 2027']);
    const invoiceEntry = invoice ? journalEntryForVoucher(invoice) : null;
    const receiptEntry = receipt ? journalEntryForVoucher(receipt) : null;
    expect(invoiceEntry?.lines).toEqual([
      { account: 'Accounts Receivable - ABC Stones', debit: 11200, credit: 0 },
      { account: 'Sales Revenue', debit: 0, credit: 10000 },
      { account: 'GST Payable', debit: 0, credit: 1200 },
    ]);
    expect(receiptEntry?.lines).toEqual([
      { account: 'Cash / Bank', debit: 11200, credit: 0 },
      { account: 'Accounts Receivable - ABC Stones', debit: 0, credit: 11200 },
    ]);
  });
  it('records the actual payment date, mode and reference on the receipt voucher', () => {
    const invoice = ['INV-7004', 'ABC Stones', '₹ 10,000', 'Paid', '31 Dec 2026', '15 Jan 2027', '18', '02 Jan 2027', 'UPI', 'UPI-REF-7004'];
    const receipt = voucherRowForInvoice([], invoice);
    expect(receipt?.[4]).toBe('UPI');
    expect(receipt?.[5]).toBe('02 Jan 2027');
    expect(receipt?.[7]).toBe('UPI-REF-7004');
    const reversal = customerReceiptReversalVoucherRowForInvoice([], invoice, '03 Jan 2027');
    expect(reversal?.[4]).toBe('UPI');
  });
  it('uses the invoice GST rate in both the sales voucher and GSTR-1 aggregation', () => {
    const invoice = ['INV-7002', 'ABC Stones', '₹ 10,000', 'Issued', '31 Dec 2026', '15 Jan 2027', '18'];
    const voucher = salesInvoiceVoucherRowForInvoice([], invoice);
    const journal = voucher ? journalEntryForVoucher(voucher) : null;
    expect(voucher?.[3]).toBe('₹11,800');
    expect(journal?.lines).toContainEqual({ account: 'GST Payable', debit: 0, credit: 1800 });
    const gstRows = applyInvoiceToGst([], invoice);
    expect(gstRows[0][3]).toBe('₹1,800');
  });
  it('supports zero-rated invoice without creating output GST', () => {
    const invoice = salesInvoiceVoucherRowForInvoice([], ['INV-7003', 'ABC Stones', '₹ 10,000', 'Issued', '31 Dec 2026', '15 Jan 2027', '0']);
    const journal = invoice ? journalEntryForVoucher(invoice) : null;
    expect(journal?.lines).toEqual([
      { account: 'Accounts Receivable - ABC Stones', debit: 10000, credit: 0 },
      { account: 'Sales Revenue', debit: 0, credit: 10000 },
    ]);
  });
  it('creates balanced credit-note and receipt reversals for a cancelled paid invoice', () => {
    const invoice = ['INV-7010', 'ABC Stones', '₹ 10,000', 'Paid', '31 Dec 2026', '15 Jan 2027', '18'];
    const creditNote = salesInvoiceReversalVoucherRowForInvoice([], invoice, '02 Jan 2027');
    const receiptReversal = customerReceiptReversalVoucherRowForInvoice([], invoice, '02 Jan 2027');
    expect(creditNote?.[2]).toBe('Sales invoice reversal INV-7010');
    expect(creditNote?.[3]).toBe('₹11,800');
    expect(receiptReversal?.[2]).toBe('Customer receipt reversal for INV-7010');
    const creditJournal = creditNote ? journalEntryForVoucher(creditNote) : null;
    const receiptJournal = receiptReversal ? journalEntryForVoucher(receiptReversal) : null;
    expect(creditJournal?.lines).toEqual([
      { account: 'Accounts Receivable - ABC Stones', debit: 0, credit: 11800 },
      { account: 'Sales Revenue', debit: 10000, credit: 0 },
      { account: 'GST Payable', debit: 1800, credit: 0 },
    ]);
    expect(receiptJournal?.lines).toEqual([
      { account: 'Cash / Bank', debit: 0, credit: 11800 },
      { account: 'Accounts Receivable - ABC Stones', debit: 11800, credit: 0 },
    ]);
  });
  it('reverses a pending GST period and carries filed-period credit notes into an open period', () => {
    const pending = [['GSTR-1', 'Dec 2026', '₹10,000', '₹1,800', 'Pending', '11 Jan 2027']];
    const invoice = ['INV-7011', 'ABC Stones', '₹ 10,000', 'Issued', '31 Dec 2026', '15 Jan 2027', '18'];
    expect(applyInvoiceReversalToGst(pending, invoice, '02 Jan 2027')[0]).toEqual(['GSTR-1', 'Dec 2026', '₹0', '₹0', 'Pending', '11 Jan 2027']);
    const filed = [['GSTR-1', 'Dec 2026', '₹10,000', '₹1,800', 'Filed', '11 Jan 2027']];
    expect(applyInvoiceReversalToGst(filed, invoice, '02 Jan 2027')[1]).toEqual(['GSTR-1', 'Jan 2027', '-₹10,000', '-₹1,800', 'Pending', '11 Feb 2027']);
  });
});

describe('quotations deep-check (v0.36)', () => {
  const seedSales = () => (moduleDemo.sales?.rows ?? []).map(r => [...r]);
  it('creates next SO Confirmed order for an Accepted quotation', () => {
    expect(orderRowForQuotation(seedSales(), ['QT-0311', 'Shree Marbles', 'Black Galaxy polished slabs', '420 sq.ft', '10 Jan 2027', 'Accepted'], '27 Dec 2026')).toEqual(['SO-0111', 'Shree Marbles', 'Black Galaxy polished slabs', '420 sq.ft', 'Confirmed', '27 Dec 2026']);
  });
  it('dedupes same customer + details + qty', () => {
    const seeds = seedSales();
    const row = orderRowForQuotation(seeds, ['QT-0311', 'Shree Marbles', 'Black Galaxy polished slabs', '420 sq.ft', '10 Jan 2027', 'Accepted'], '27 Dec 2026');
    expect(row).not.toBeNull();
    expect(orderRowForQuotation([...seeds, row as string[]], ['QT-0311', 'Shree Marbles', 'Black Galaxy polished slabs', '420 sq.ft', '10 Jan 2027', 'Accepted'], '27 Dec 2026')).toBeNull();
  });
});

describe('gst deep-check (v0.37)', () => {
  const seedGst = () => (moduleDemo.gst?.rows ?? []).map(r => [...r]);
  it('Issued invoice aggregates into Pending GSTR-1 period row at 12%', () => {
    const out = applyInvoiceToGst(seedGst(), ['INV-5013', 'Royal Buildmart', '₹ 2,16,000', 'Issued', '26 Dec 2026', '08 Jan 2027']);
    expect(out).toHaveLength(3);
    expect(out[2][2]).toBe('₹11,76,000');
    expect(out[2][3]).toBe('₹1,41,120');
  });
  it('creates new period row and GST payable metric sums Pending GST', () => {
    const out = applyInvoiceToGst(seedGst(), ['INV-5099', 'Test', '₹ 1,00,000', 'Issued', '05 Jan 2027', '20 Jan 2027']);
    expect(out).toHaveLength(4);
    expect(out[3]).toEqual(['GSTR-1', 'Jan 2027', '₹1,00,000', '₹12,000', 'Pending', '11 Feb 2027']);
    expect(metricValueFor('GST payable (₹)', seedGst())).toBe('₹1,15,200');
  });
});

describe('enquiries deep-check (v0.38)', () => {
  const seedQuot = () => (moduleDemo.quotations?.rows ?? []).map(r => [...r]);
  const enq201 = ['ENQ-201', 'Hotel Shree Palace', 'Black Galaxy counter slabs', '300 sq.ft', 'Converted', '27 Dec 2026'];
  it('creates next QT Open row for a Converted enquiry', () => {
    expect(quotationRowForEnquiry(seedQuot(), enq201, '10 Jan 2027')).toEqual(['QT-0314', 'Hotel Shree Palace', 'Black Galaxy counter slabs', '300 sq.ft', '10 Jan 2027', 'Open']);
  });
  it('dedupes same customer + details + qty', () => {
    const seeds = seedQuot();
    const row = quotationRowForEnquiry(seeds, enq201, '10 Jan 2027');
    expect(quotationRowForEnquiry([...seeds, row as string[]], enq201, '11 Jan 2027')).toBeNull();
  });
});

describe('payroll deep-check (v0.40)', () => {
  const seedAcc = () => (moduleDemo.accounting?.rows ?? []).map(r => [...r]);
  const seedPay = () => (moduleDemo.payroll?.rows ?? []).map(r => [...r]);
  it('creates a period-specific PY salary voucher for a Paid payroll row', () => {
    const pay = ['Suresh Sharma', 'Supervisor', '₹ 32,000', '₹ 3,200', '₹ 28,800', 'Paid', 'Dec 2026'];
    const row = payrollVoucherRowForPayroll(seedAcc(), pay, '27 Dec 2026');
    expect(row).toEqual(['PY-0065', 'Suresh Sharma', 'Salary payment - Dec 2026', '₹28,800', 'Bank transfer', '27 Dec 2026', 'Posted', '32000', '3200']);
    expect(payrollVoucherRowForPayroll([...seedAcc(), row as string[]], pay, '28 Dec 2026')).toBeNull();
    expect(payrollVoucherRowForPayroll(seedAcc(), ['Suresh Sharma', 'Supervisor', '₹ 32,000', '₹ 2,000', '₹ 28,800', 'Paid', 'Dec 2026'], '27 Dec 2026')).toBeNull();
  });
  it('allows the same employee and salary amount to be paid in a different period', () => {
    const dec = payrollVoucherRowForPayroll(seedAcc(), ['Suresh Sharma', 'Supervisor', '₹ 32,000', '₹ 3,200', '₹ 28,800', 'Paid', 'Dec 2026'], '27 Dec 2026');
    const jan = payrollVoucherRowForPayroll([...seedAcc(), dec as string[]], ['Suresh Sharma', 'Supervisor', '₹ 32,000', '₹ 3,200', '₹ 28,800', 'Paid', 'Jan 2027'], '27 Jan 2027');
    expect(jan?.[0]).toBe('PY-0066');
    expect(jan?.[2]).toBe('Salary payment - Jan 2027');
  });
  it('posts gross salary expense, statutory deductions and net cash payment separately', () => {
    const voucher = payrollVoucherRowForPayroll([], ['Suresh Sharma', 'Supervisor', '₹ 32,000', '₹ 3,200', '₹ 28,800', 'Paid', 'Dec 2026'], '27 Dec 2026');
    const journal = voucher ? journalEntryForVoucher(voucher) : null;
    expect(journal?.lines).toEqual([
      { account: 'Salary Expense', debit: 32000, credit: 0 },
      { account: 'Salary Deductions Payable', debit: 0, credit: 3200 },
      { account: 'Cash / Bank', debit: 0, credit: 28800 },
    ]);
  });
  it('reverses all payroll gross, deduction and net-pay journal lines', () => {
    const journal = journalEntryForVoucher(['PY-R1', 'Suresh Sharma', 'Reversal of Salary payment - Dec 2026', '₹28,800', 'Reversal', '27 Dec 2026', 'Posted', '32000', '3200']);
    expect(journal?.lines).toEqual([
      { account: 'Salary Expense', debit: 0, credit: 32000 },
      { account: 'Salary Deductions Payable', debit: 3200, credit: 0 },
      { account: 'Cash / Bank', debit: 28800, credit: 0 },
    ]);
  });
  it('creates one period-linked payroll reversal voucher with the original gross/deduction split', () => {
    const original = ['PY-0065', 'Suresh Sharma', 'Salary payment - Dec 2026', '₹28,800', 'Bank transfer', '27 Dec 2026', 'Posted', '32000', '3200'];
    const reversal = payrollReversalVoucherRowForPayroll([original], original, '31 Dec 2026');
    expect(reversal).toEqual(['PYR-0001', 'Suresh Sharma', 'Reversal of Salary payment - Dec 2026', '₹28,800', 'Bank transfer', '31 Dec 2026', 'Posted', '32000', '3200']);
    const journal = reversal ? journalEntryForVoucher(reversal) : null;
    expect(journal?.lines).toEqual([
      { account: 'Salary Expense', debit: 0, credit: 32000 },
      { account: 'Salary Deductions Payable', debit: 3200, credit: 0 },
      { account: 'Cash / Bank', debit: 28800, credit: 0 },
    ]);
    expect(payrollReversalVoucherRowForPayroll([original, reversal as string[]], original, '31 Dec 2026')).toBeNull();
  });
  it('preserves paise exactly in payroll voucher, journal and reversal', () => {
    const pay = ['Decimal Employee', 'Operator', '₹ 100.50', '₹ 10.25', '₹ 90.25', 'Paid', 'Dec 2026'];
    const voucher = payrollVoucherRowForPayroll([], pay, '27 Dec 2026');
    expect(voucher?.[3]).toBe('₹90.25');
    const journal = voucher ? journalEntryForVoucher(voucher) : null;
    expect(journal?.lines).toEqual([
      { account: 'Salary Expense', debit: 100.5, credit: 0 },
      { account: 'Salary Deductions Payable', debit: 0, credit: 10.25 },
      { account: 'Cash / Bank', debit: 0, credit: 90.25 },
    ]);
    const reversal = voucher ? payrollReversalVoucherRowForPayroll([voucher], voucher, '31 Dec 2026') : null;
    expect(reversal?.[3]).toBe('₹90.25');
    const reversedJournal = reversal ? journalEntryForVoucher(reversal) : null;
    expect(reversedJournal?.lines).toEqual([
      { account: 'Salary Expense', debit: 0, credit: 100.5 },
      { account: 'Salary Deductions Payable', debit: 10.25, credit: 0 },
      { account: 'Cash / Bank', debit: 90.25, credit: 0 },
    ]);
  });
  it('rejects payroll amount mismatches greater than one paisa', () => {
    expect(payrollVoucherRowForPayroll([], ['Decimal Employee', 'Operator', '₹ 100.50', '₹ 10.25', '₹ 90.00', 'Paid', 'Dec 2026'], '27 Dec 2026')).toBeNull();
  });
  it('total payroll metric sums NET PAY', () => {
    expect(metricValueFor('Total payroll (₹)', seedPay())).toBe('₹60,300');
  });
});

describe('block costing deep-check (v0.42)', () => {
  const seedBc = () => (moduleDemo.blockCosting?.rows ?? []).map(r => [...r]);
  it('recomputes TOTAL COST and COST / SQ.FT from component columns', () => {
    const row = seedBc()[0].map((v, i) => (i === 8 || i === 10 ? '' : v));
    expect(blockCostingComputed(row)).toEqual({ total: '₹1,40,000', perSqFt: '₹340' });
  });
  it('total cost and avg block cost metrics read seed values', () => {
    expect(metricValueFor('Total cost (₹)', seedBc())).toBe('₹3,94,800');
    expect(metricValueFor('Avg block cost/sq.ft', seedBc())).toBe('₹346');
  });
});

describe('cost reconciliation deep-check (v0.43)', () => {
  const seedCr = () => (moduleDemo.costReconciliation?.rows ?? []).map(r => [...r]);
  it('variance is allocated minus actual', () => {
    const zeroed = seedCr().map(r => r[0] === 'JOB-3302' ? [...r.slice(0, 4), '₹0', r[5]] : r);
    expect(costReconciliationVariance(zeroed.find(r => r[0] === 'JOB-3302') as string[])).toBe('₹2,300');
    expect(costReconciliationVariance(seedCr().find(r => r[0] === 'JOB-3301') as string[])).toBe('₹0');
  });
  it('variance and pending metrics come from rows', () => {
    expect(metricValueFor('Variance (₹)', seedCr())).toBe('₹2,300');
    expect(metricValueFor('Pending reconciliation', seedCr())).toBe('1');
    expect(metricValueFor('Reconciled jobs', seedCr())).toBe('2');
  });
});

describe('costing deep-check (v0.44)', () => {
  const seedCosting = () => (moduleDemo.costing?.rows ?? []).map(r => [...r]);
  it('production cost and profit recompute from own columns', () => {
    const zeroed = seedCosting().map(r => r[1] === 'JOB-3301' ? [...r.slice(0, 5), '₹0', r[6], r[7], '₹0', r[9]] : r);
    expect(costingComputed(zeroed.find(r => r[1] === 'JOB-3301') as string[])).toEqual({ production: '₹5,12,400', profit: '₹1,27,600' });
  });
  it('gross profit metric sums profit column', () => {
    expect(metricValueFor('Gross profit (₹)', seedCosting())).toBe('₹2,39,500');
    expect(metricValueFor('Jobs costed', seedCosting())).toBe('3');
  });
});

describe('worker performance deep-check (v0.45)', () => {
  const seedWp = () => (moduleDemo.workerPerformance?.rows ?? []).map(r => [...r]);
  it('efficiency is slabs divided by target', () => {
    const zeroed = seedWp().map(r => r[0] === 'Ramesh Kumar' ? [...r.slice(0, 5), '0%', r[6]] : r);
    expect(workerEfficiency(zeroed.find(r => r[0] === 'Ramesh Kumar') as string[])).toBe('80%');
    expect(workerEfficiency(['X', 'Operator', 'A', '5', '0', '0%', 'Active'])).toBe('—');
  });
  it('worker metrics come from rows', () => {
    expect(metricValueFor('Total workers', seedWp())).toBe('3');
    expect(metricValueFor('Active workers', seedWp())).toBe('3');
    expect(metricValueFor('Shift A workers', seedWp())).toBe('2');
  });
});

describe('reports deep-check (v0.46)', () => {
  const seedSlabs = () => (moduleDemo.slabInventory?.rows ?? []).map(r => [...r]);
  it('seed slab rows give a non-zero stock valuation for the reports fallback', () => {
    expect(stockValuation(seedSlabs())).toBeGreaterThan(0);
    expect(stockValuation([])).toBe(0);
  });
});

describe('attendance deep-check (v0.47)', () => {
  const seedAtt = () => (moduleDemo.attendance?.rows ?? []).map(r => [...r]);
  it('today metrics count only today-dated rows', () => {
    expect(metricValueFor('Present today', seedAtt())).toBe('2');
    expect(metricValueFor('On leave today', seedAtt())).toBe('1');
    expect(metricValueFor('Total employees', seedAtt())).toBe('3');
    const stale = [...seedAtt(), ['Old Person', 'Production', 'A', 'Present', '26 Dec 2026', '09:00 AM'], ['Leave Person', 'Production', 'A', 'On Leave', '25 Dec 2026', '—']];
    expect(metricValueFor('Present today', stale)).toBe('2');
    expect(metricValueFor('On leave today', stale)).toBe('1');
    expect(metricValueFor('Total employees', stale)).toBe('5');
  });
});

describe("manual voucher reversal", () => {
  it("creates a uniquely numbered reversal voucher and reverses an expense journal", () => {
    const original = ["EX-0032", "Electricity", "Factory utility expense", "₹ 32,500", "UPI", "26 Dec 2026", "Posted"];
    const reversal = accountingReversalVoucherRow([original], original, "31 Dec 2026");
    expect(reversal).toEqual(["RV-0001", "Electricity", "Reversal of Factory utility expense [EX-0032]", "₹32,500", "UPI", "31 Dec 2026", "Posted"]);
    const journal = reversal ? journalEntryForVoucher(reversal) : null;
    expect(journal?.lines).toEqual([
      { account: "Expense - Electricity", debit: 0, credit: 32500 },
      { account: "Cash / Bank", debit: 32500, credit: 0 },
    ]);
    expect(accountingReversalVoucherRow([original, reversal as string[]], original, "31 Dec 2026")).toBeNull();
  });
});
describe("expense reversal decimal precision", () => {
  it("reverses the exact paise amount in voucher, journal and party ledger", () => {
    const original = ["EX-DEC-1", "Electricity", "Factory utility expense", "₹32,500.75", "UPI", "26 Dec 2026", "Posted"];
    const originalJournal = journalEntryForVoucher(original);
    const reversal = accountingReversalVoucherRow([original], original, "31 Dec 2026");
    expect(reversal?.[3]).toBe("₹32,500.75");
    const reversalJournal = reversal ? journalEntryForVoucher(reversal) : null;
    expect(originalJournal?.lines).toEqual([
      { account: "Expense - Electricity", debit: 32500.75, credit: 0 },
      { account: "Cash / Bank", debit: 0, credit: 32500.75 },
    ]);
    expect(reversalJournal?.lines).toEqual([
      { account: "Expense - Electricity", debit: 0, credit: 32500.75 },
      { account: "Cash / Bank", debit: 32500.75, credit: 0 },
    ]);
    const originalLedger = ledgerRowForVoucher([], original);
    const reversalLedger = reversal ? ledgerRowForVoucher(originalLedger ? [originalLedger] : [], reversal) : null;
    expect(reversalLedger?.[7]).toBe("0");
  });
});
describe("accounting-impact record guards", () => {
  it("protects issued invoices but allows the normal Issued to Paid transition", () => {
    const issued = ["INV-1", "ABC Stones", "₹11,200", "Issued", "31 Dec 2026", "15 Jan 2027", "12"];
    expect(moduleAccountingLockReason("invoices", issued)).toBe("posted-invoice-delete");
    expect(moduleAccountingLockReason("invoices", issued, [...issued.slice(0, 3), "Paid", ...issued.slice(4)])).toBeNull();
    const paid = [...issued.slice(0, 3), "Paid", ...issued.slice(4), "02 Jan 2027", "UPI", "UPI-REF-1"];
    expect(moduleAccountingLockReason("invoices", paid, [...paid.slice(0, 7), "03 Jan 2027", ...paid.slice(8)])).toBe("posted-invoice-edit");
    expect(moduleAccountingLockReason("invoices", paid, [...paid.slice(0, 3), "Cancelled", ...paid.slice(4)])).toBeNull();
    expect(moduleAccountingLockReason("invoices", issued, [...issued.slice(0, 3), "Cancelled", ...issued.slice(4)])).toBeNull();
    expect(moduleAccountingLockReason("invoices", [...issued.slice(0, 3), "Paid", ...issued.slice(4)], [...issued.slice(0, 3), "Cancelled", ...issued.slice(4)])).toBeNull();
    expect(moduleAccountingLockReason("invoices", [...issued.slice(0, 3), "Cancelled", ...issued.slice(4)], [...issued.slice(0, 3), "Issued", ...issued.slice(4)])).toBe("posted-invoice-edit");
    expect(moduleAccountingLockReason("invoices", [...issued.slice(0, 3), "Paid", ...issued.slice(4)], [...issued.slice(0, 3), "Issued", ...issued.slice(4)])).toBe("posted-invoice-edit");
    expect(moduleAccountingLockReason("invoices", issued, [...issued.slice(0, 2), "₹12,000", ...issued.slice(3)])).toBe("posted-invoice-edit");
  });
  it("allows only a Posted to Reversed transition for accounting vouchers", () => {
    const posted = ["EX-0032", "Electricity", "Factory utility expense", "₹32,500", "UPI", "26 Dec 2026", "Posted"];
    const reversed = [...posted.slice(0, 6), "Reversed"];
    expect(moduleAccountingLockReason("accounting", posted)).toBe("posted-voucher-delete");
    expect(moduleAccountingLockReason("accounting", posted, reversed)).toBeNull();
    expect(moduleAccountingLockReason("accounting", posted, [...posted.slice(0, 3), "₹35,000", ...posted.slice(4)])).toBe("posted-voucher-edit");
    expect(moduleAccountingLockReason("accounting", reversed)).toBe("posted-voucher-delete");
  });
  it("protects block and slab records once an inventory movement is posted", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => JSON.stringify([{ sourceId: "PUR-1", itemId: "BLK-1", movement: "IN", quantity: 8, unit: "TON" }]) } });
    try {
      const block = ["BLK-1", "Black Galaxy", "10 × 6 × 5 ft", "8 TON", "Yard A", "Available", "Supplier", "₹125000"];
      const slab = ["SLB-1", "Black Galaxy", "Mirror Gloss · Rack A1", "10 × 5 ft", "18 mm", "Available", "BLK-1", "", "Manual", "A", "Rack A1", "₹6200"];
      expect(moduleAccountingLockReason("blockYard", block)).toBe("posted-inventory-delete");
      expect(moduleAccountingLockReason("blockYard", block, [...block.slice(0, 3), "7 TON", ...block.slice(4)])).toBe("posted-inventory-edit");
      expect(moduleAccountingLockReason("slabInventory", slab, [...slab.slice(0, 3), "9 × 5 ft", ...slab.slice(4)])).toBeNull();
      const slabStorage = { getItem: () => JSON.stringify([{ sourceId: "QC-1", itemId: "SLB-1", movement: "ADJUST", quantity: 1, unit: "slab" }]) };
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: slabStorage });
      expect(moduleAccountingLockReason("slabInventory", slab)).toBe("posted-inventory-delete");
      expect(moduleAccountingLockReason("slabInventory", slab, [...slab.slice(0, 3), "9 × 5 ft", ...slab.slice(4)])).toBe("posted-inventory-edit");
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
  it("protects paid payroll and dispatched sales from un-reversed edits/deletes", () => {
    const paidPayroll = ["Ramesh", "Operator", "₹18,000", "₹1,800", "₹16,200", "Paid", "Dec 2026"];
    const dispatchedSale = ["SO-1", "ABC Stones", "Granite slabs", "50 sq.ft", "Dispatched", "31 Dec 2026"];
    expect(moduleAccountingLockReason("payroll", paidPayroll)).toBe("paid-payroll-delete");
    expect(moduleAccountingLockReason("payroll", paidPayroll, [...paidPayroll.slice(0, 5), "Reversed", ...paidPayroll.slice(6)])).toBeNull();
    expect(moduleAccountingLockReason("payroll", [...paidPayroll.slice(0, 5), "Reversed", ...paidPayroll.slice(6)])).toBe("paid-payroll-delete");
    expect(moduleAccountingLockReason("payroll", paidPayroll, [...paidPayroll.slice(0, 4), "₹17,000", ...paidPayroll.slice(5)])).toBe("paid-payroll-edit");
    expect(moduleAccountingLockReason("sales", dispatchedSale)).toBe("dispatched-sale-delete");
    expect(moduleAccountingLockReason("sales", dispatchedSale, [...dispatchedSale.slice(0, 3), "60 sq.ft", ...dispatchedSale.slice(4)])).toBe("dispatched-sale-edit");
    expect(moduleAccountingLockReason("sales", ["SO-2", "ABC", "Granite", "50 sq.ft", "Processing", "31 Dec 2026"])).toBeNull();
  });
});
