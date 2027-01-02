import { describe, expect, it } from "vitest";
import { billStatutoryAmounts, billVoucherSignature, clearDraftBillVoucherReferences, draftBills, phase2Summary, planPhase2Vouchers, setDraftBillVoucherReference, tripAllocations, validatePhase2, type Phase2Bill, type Phase2PurchaseDraft } from "./phase2Purchase";
import { buildPurchaseReconciliation } from "./purchaseReconciliation";
import { isValidStoredPurchaseReturn } from "./phase2Purchase";
import { todayISO } from "./validation";
import { allocatePurchaseLandedCosts } from "./blockPurchaseCalculations";

const draft = (): Phase2PurchaseDraft => ({
  id: "BP-2026-0001", date: "2026-01-02", supplier: "ABC Stones", rate: "1000", status: "Inwarded",
  blocks: [
    { id: "B1", weightTon: "10", supplierMark: "A-1" },
    { id: "B2", weightTon: "20", supplierMark: "A-2" },
  ],
  supplierBills: [
    { invoiceNo: "INV-1", billDate: "2026-01-03", taxableAmount: "10000", gstRate: "18", gstTreatment: "taxable", itcEligible: true, tdsRate: "1", tdsSection: "194Q" },
    { invoiceNo: "INV-2", billDate: "2026-01-04", taxableAmount: "20000", gstRate: "18", gstTreatment: "taxable", itcEligible: false, tdsRate: "1", tdsSection: "194Q" },
  ],
  trips: [
    { id: "TRIP-1", date: "2026-01-02", vehicleNo: "RJ-01", grossWeightTon: "30.5", tareWeightTon: "0.5", blockIds: ["B1", "B2"], freight: "3000" },
  ],
  purchaseReturns: [{ id: "RET-1", date: "2026-01-05", blockId: "B1", weightTon: "2", amount: "2000", reason: "Broken block" }],
  supplierNotes: [
    { id: "NOTE-1", kind: "CREDIT", number: "CN-1", date: "2026-01-06", amount: "1000", reason: "Rate difference" },
    { id: "NOTE-2", kind: "DEBIT", number: "DN-1", date: "2026-01-06", amount: "500", reason: "Penalty" },
  ],
  payments: [{ amount: "5000" }],
});

describe("persisted purchase return integrity", () => {
  const valid = { id: "RET-1", date: "2026-01-05", blockId: "B1", weightTon: "2", amount: "2000", reason: "Broken block" };
  it("accepts a complete positive return record", () => {
    expect(isValidStoredPurchaseReturn(valid)).toBe(true);
  });
  it.each([
    ["missing date", { ...valid, date: "" }],
    ["array-shaped record", []],
    ["invalid date", { ...valid, date: "2026-02-30" }],
    ["future date", { ...valid, date: (() => { const date = new Date(`${todayISO()}T00:00:00`); date.setDate(date.getDate() + 1); return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; })() }],
    ["missing block", { ...valid, blockId: " " }],
    ["zero weight", { ...valid, weightTon: "0" }],
    ["negative weight", { ...valid, weightTon: "-1" }],
    ["non-finite weight", { ...valid, weightTon: "NaN" }],
    ["zero amount", { ...valid, amount: "0" }],
    ["missing reason", { ...valid, reason: " " }],
    ["invalid voucher reference", { ...valid, accountingVoucherId: 12 }],
  ])("rejects %s", (_label, value) => {
    expect(isValidStoredPurchaseReturn(value)).toBe(false);
  });
});

describe("Phase 2 complete purchase operations", () => {
  it("aggregates multiple supplier bills with per-bill GST, ITC and TDS", () => {
    const row = draft();
    expect(draftBills(row)).toHaveLength(2);
    const summary = phase2Summary(row);
    expect(summary.gst).toBe(5400);
    expect(summary.itc).toBe(1800);
    expect(summary.tds).toBe(300);
    expect(summary.grossPayable).toBe(35400);
    expect(summary.supplierPayable).toBe(35100);
    expect(validatePhase2(row)).toEqual([]);
  });

  it("uses a manually entered GST amount without recalculating it from the percentage", () => {
    const amounts = billStatutoryAmounts({ invoiceNo: "MANUAL", billDate: "2026-01-03", taxableAmount: "100000", gstRate: "5", gstMode: "manual", gstAmount: "12345" });
    expect(amounts.gst).toBe(12345);
    expect(amounts.itc).toBe(12345);
    expect(amounts.supplierPayable).toBe(112345);
  });

  it("uses the manually entered GST amount to derive taxable value for GST-inclusive invoices", () => {
    const amounts = billStatutoryAmounts({ invoiceNo: "MANUAL-INCLUSIVE", billDate: "2026-01-03", taxableAmount: "105000", gstRate: "5", gstInclusive: true, gstMode: "manual", gstAmount: "6000" });
    expect(amounts.taxableAfterDiscount).toBe(99000);
    expect(amounts.gst).toBe(6000);
    expect(amounts.invoiceTotal).toBe(105000);
    const zeroRate = billStatutoryAmounts({ invoiceNo: "MANUAL-ZERO-RATE", billDate: "2026-01-03", taxableAmount: "105000", gstRate: "0", gstInclusive: true, gstMode: "manual", gstAmount: "5000" });
    expect(zeroRate.taxableAfterDiscount).toBe(100000);
    expect(zeroRate.invoiceTotal).toBe(105000);
    const row = draft();
    row.supplierBills = [{ invoiceNo: "BAD-MANUAL-INCLUSIVE", billDate: "2026-01-03", taxableAmount: "105000", gstRate: "5", gstInclusive: true, gstMode: "manual", gstAmount: "106000" }];
    expect(validatePhase2(row)).toContain("Manual GST exceeds GST-inclusive invoice amount: BAD-MANUAL-INCLUSIVE");
  });

  it("applies configurable GST treatment and blocks ITC on non-taxable or blocked bills", () => {
    const exempt = billStatutoryAmounts({ invoiceNo: "EX", billDate: "2026-01-03", taxableAmount: "10000", gstRate: "18", gstTreatment: "exempt" });
    expect(exempt.gst).toBe(0);
    expect(exempt.itc).toBe(0);
    expect(exempt.supplierPayable).toBe(10000);
    const composition = billStatutoryAmounts({ invoiceNo: "COMP", billDate: "2026-01-03", taxableAmount: "10000", gstRate: "18", gstTreatment: "composition", itcEligible: true });
    expect(composition.effectiveGstRate).toBe(0);
    expect(composition.itc).toBe(0);
  });

  it("deducts TDS only on taxable value, excluding GST", () => {
    const amounts = billStatutoryAmounts({ invoiceNo: "TDS", billDate: "2026-01-03", taxableAmount: "10000", gstRate: "18", tdsRate: "2", tdsSection: "194Q" });
    expect(amounts.gst).toBe(1800);
    expect(amounts.tds).toBe(200);
    expect(amounts.supplierPayable).toBe(11600);
    expect(amounts.tdsSection).toBe("194Q");
  });

  it("extracts taxable and GST from a GST-inclusive bill amount", () => {
    const amounts = billStatutoryAmounts({ invoiceNo: "INC", billDate: "2026-01-03", taxableAmount: "105000", gstRate: "5", gstInclusive: true });
    expect(amounts.taxableAfterDiscount).toBe(100000);
    expect(amounts.gst).toBe(5000);
    expect(amounts.invoiceTotal).toBe(105000);
    expect(amounts.supplierPayable).toBe(105000);
    const exclusive = billStatutoryAmounts({ invoiceNo: "EXC", billDate: "2026-01-03", taxableAmount: "100000", gstRate: "5" });
    expect(exclusive.gst).toBe(5000);
    expect(exclusive.invoiceTotal).toBe(105000);
  });

  it("rejects duplicate or missing block identities and invalid block weights", () => {
    const duplicate = draft();
    duplicate.blocks = [
      { id: "B-1", weightTon: "10" },
      { id: " b-1 ", weightTon: "12" },
    ];
    expect(validatePhase2(duplicate)).toContain("Duplicate or missing block ID");

    const missing = draft();
    missing.blocks = [{ id: "", weightTon: "10" }];
    expect(validatePhase2(missing)).toContain("Duplicate or missing block ID");

    const invalidWeight = draft();
    invalidWeight.blocks = [{ id: "B-INVALID", weightTon: "NaN" }];
    expect(validatePhase2(invalidWeight)).toContain("Invalid block weight: B-INVALID");
  });

  it("allocates multiple trips by TON and flags weighment or duplicate block assignment", () => {
    const row = draft();
    row.trips = [
      { id: "T1", date: "2026-01-02", vehicleNo: "RJ-01", grossWeightTon: "10", tareWeightTon: "0", blockIds: ["B1"], freight: "1000" },
      { id: "T2", date: "2026-01-03", vehicleNo: "RJ-02", grossWeightTon: "20", tareWeightTon: "0", blockIds: ["B2"], freight: "2000" },
    ];
    const result = tripAllocations(row);
    expect(result.warnings).toEqual([]);
    expect(result.trips.map(t => t.rows[0].allocatedExpense)).toEqual([1000, 2000]);
    row.trips[1].blockIds = ["B1", "B2"];
    row.trips[1].grossWeightTon = "21"; // duplicate B1 is excluded, so remaining 20 TON must fail this weighment
    const warnings = validatePhase2(row);
    expect(warnings).toContain("Duplicate block assignment in trip T2");
    expect(warnings).toContain("Trip T2 weighment does not match assigned blocks");
  });

  it("detects duplicate block IDs repeated inside the same trip without double-counting weight", () => {
    const row = draft();
    row.trips = [{ id: "T1", date: "2026-01-02", vehicleNo: "RJ-01", blockIds: ["B1", "B1"] }];
    const result = tripAllocations(row);
    expect(result.warnings).toContain("Duplicate block assignment in trip T1");
    expect(result.trips[0].weightTon).toBe(10);
  });

  it("detects unknown block IDs and still reports genuinely unassigned blocks", () => {
    const row = draft();
    row.trips = [{ id: "T1", date: "2026-01-02", vehicleNo: "RJ-01", blockIds: ["B1", "MISSING"] }];
    const result = tripAllocations(row);
    expect(result.warnings).toContain("Unknown block assignment in trip T1: MISSING");
    expect(result.warnings.some(message => message.includes("B2"))).toBe(true);
    expect(result.trips[0].weightTon).toBe(10);
  });

  it("does not net unallocated supplier advances against the bill and only counts journal-linked allocations", () => {
    const row = draft();
    row.payments = [...(row.payments || []), { amount: "1000", isAdvance: true }];
    row.advanceAdjustments = [{ amount: "800" }];
    expect(phase2Summary(row).supplierOutstanding).toBe(27600);
    row.advanceAdjustments = [{ amount: "800", accountingVoucherId: "AADJ-1" }];
    const summary = phase2Summary(row);
    expect(summary.supplierAdvancePaid).toBe(1000);
    expect(summary.advanceAdjusted).toBe(800);
    expect(summary.supplierAdvanceAvailable).toBe(200);
    expect(summary.supplierPaid).toBe(5800);
    expect(summary.supplierOutstanding).toBe(26800);
  });

  it("reduces net payable by returns and credit notes, increases by debit notes", () => {
    const summary = phase2Summary(draft());
    expect(summary.purchaseReturns).toBe(2000);
    expect(summary.creditNotes).toBe(1000);
    expect(summary.debitNotes).toBe(500);
    expect(summary.netSupplierPayable).toBe(32600);
    expect(summary.supplierOutstanding).toBe(27600);
  });

  it("shows supplier credit separately when a paid bill is reduced by a return", () => {
    const row = draft();
    row.purchaseReturns = [];
    row.supplierNotes = [];
    const payableBeforeReturn = phase2Summary(row).netSupplierPayable;
    row.payments = [{ amount: String(payableBeforeReturn), isAdvance: false }];
    row.purchaseReturns = [{ id: "RET-PAID", date: "2026-01-05", amount: "1000" }];
    const summary = phase2Summary(row);
    expect(summary.supplierOutstanding).toBe(0);
    expect(summary.supplierCredit).toBe(1000);
  });

  it("blocks duplicate invoices, duplicate note numbers, excess returns and excess credit notes", () => {
    const row = draft();
    row.supplierBills!.push({ ...row.supplierBills![0] });
    row.supplierNotes!.push({ id: "NOTE-3", kind: "CREDIT", number: "CN-1", date: "2026-01-06", amount: "100", reason: "Repeat" });
    row.purchaseReturns!.push({ id: "RET-2", date: "2026-01-05", blockId: "B1", weightTon: "9", amount: "9000", reason: "Too much" });
    row.supplierNotes!.push({ id: "NOTE-4", kind: "CREDIT", number: "CN-2", date: "2026-01-06", amount: "999999", reason: "Excess" });
    const warnings = validatePhase2(row, [row, { ...draft(), id: "BP-2026-0002" }]);
    expect(warnings).toContain("Duplicate supplier invoice in this purchase: INV-1");
    expect(warnings).toContain("Duplicate supplier invoice: INV-1");
    expect(warnings).toContain("Duplicate debit/credit note in this purchase: CN-1");
    expect(warnings).toContain("Duplicate debit/credit note: CN-1");
    expect(warnings).toContain("Return weight exceeds purchased weight for block B1");
    expect(warnings).toContain("Credit note exceeds bill payable: CN-2");
  });

  it("rejects zero, negative, non-finite and duplicate purchase return records", () => {
    const row = draft();
    row.purchaseReturns = [
      { id: "RET-X", date: "2026-01-05", blockId: "B1", weightTon: "0", amount: "100", reason: "Invalid zero weight" },
      { id: "RET-Y", date: "2026-01-05", blockId: "B1", weightTon: "-2", amount: "100", reason: "Invalid negative weight" },
      { id: "RET-Z", date: "2026-01-05", blockId: "B1", weightTon: "1", amount: "-10", reason: "Invalid amount" },
      { id: "RET-Z", date: "2026-01-05", blockId: "B1", weightTon: "1", amount: "100", reason: "Duplicate ID" },
    ];
    const warnings = validatePhase2(row);
    expect(warnings).toContain("Invalid return weight: RET-X");
    expect(warnings).toContain("Invalid return weight: RET-Y");
    expect(warnings).toContain("Invalid return amount: RET-Z");
    expect(warnings).toContain("Duplicate or missing purchase return ID");
  });

  it("blocks combined purchase returns and credit notes above total bill payable", () => {
    const row = draft();
    row.supplierBills = [{ invoiceNo: "LIMIT-1", billDate: "2026-01-03", taxableAmount: "10000", gstRate: "0" }];
    row.purchaseReturns = [{ id: "RET-LIMIT", date: "2026-01-05", blockId: "B1", weightTon: "6", amount: "6000", reason: "Returned block" }];
    row.supplierNotes = [{ id: "CN-LIMIT", kind: "CREDIT", number: "CN-LIMIT", date: "2026-01-06", amount: "5000", reason: "Rate difference" }];
    const warnings = validatePhase2(row);
    expect(warnings).toContain("Purchase returns and credit notes exceed total bill payable");
  });

  it("feeds multiple bills and statutory adjustments into purchase reconciliation", () => {
    const [row] = buildPurchaseReconciliation([draft()]);
    expect(row.invoiceNo).toBe("INV-1, INV-2");
    expect(row.gstAmount).toBe(5400);
    expect(row.itcAmount).toBe(1800);
    expect(row.tdsAmount).toBe(300);
    expect(row.returnsAmount).toBe(2000);
    expect(row.creditNotesAmount).toBe(1000);
    expect(row.debitNotesAmount).toBe(500);
    expect(row.supplierPayable).toBe(32600);
    expect(row.warnings).toEqual([]);
  });
});

describe("planPhase2Vouchers", () => {
  const empty = (): Phase2PurchaseDraft => ({ ...draft(), supplierBills: [], purchaseReturns: [], supplierNotes: [] });
  const bill = (patch: Partial<Phase2Bill> = {}): Phase2Bill => ({
    invoiceNo: "INV-9", billDate: "2026-01-10", taxableAmount: "10000", gstRate: "18", gstTreatment: "taxable", itcEligible: true, tdsRate: "1", tdsSection: "194Q", freight: "600", freightMode: "purchase_bill", ...patch,
  });
  const balanced = (lines: Array<{ debit: number; credit: number }>) =>
    expect(lines.reduce((s, l) => s + l.debit, 0)).toBeCloseTo(lines.reduce((s, l) => s + l.credit, 0), 2);

  it("includes own-truck freight in landed cost without adding supplier or transporter payable", () => {
    const baseBill = bill({ freight: "600", freightMode: "purchase_bill" });
    const ownTruckBill = bill({ freight: "600", freightMode: "purchase_bill", ownTruckFreight: "500" });
    const baseSummary = phase2Summary({ ...empty(), supplierBills: [baseBill] });
    const ownTruckSummary = phase2Summary({ ...empty(), supplierBills: [ownTruckBill] });
    expect(ownTruckSummary.ownTruckFreight).toBe(500);
    expect(ownTruckSummary.supplierPayable).toBe(baseSummary.supplierPayable);
    expect(ownTruckSummary.transporterPayable).toBe(0);

    const landed = allocatePurchaseLandedCosts(
      [{ id: "B1", weightTon: 10 }],
      [{ taxableAfterDiscount: 10000, freight: 600, ownTruckFreight: 500 }],
    );
    expect(landed.valid).toBe(true);
    expect(landed.landedTotal).toBe(11100);
    expect(landed.rows[0].allocatedExpenses).toBe(1100);
  });

  it("posts own-truck freight as inventory reclassification without creating a supplier or transporter payable", () => {
    const billWithOwnTruck = bill({ ownTruckFreight: "12000" });
    const actions = planPhase2Vouchers(empty(), { ...empty(), supplierBills: [billWithOwnTruck] });
    const ownTruck = actions.find(action => action.kind === "own-truck-freight");
    expect(ownTruck).toMatchObject({
      voucherField: "ownTruckFreightVoucherId",
      party: "Vehicle / Fuel",
      amount: 12000,
      mode: "Reclassification",
      lines: [
        { account: "Inventory / Purchase", debit: 12000, credit: 0 },
        { account: "Vehicle / Fuel Expense", debit: 0, credit: 12000 },
      ],
    });
    expect(actions.filter(action => action.kind === "own-truck-freight")).toHaveLength(1);
    expect(actions.some(action => action.party === "Vehicle / Fuel" && /Accounts Payable/.test(JSON.stringify(action.lines)))).toBe(false);
    expect(actions.every(action => Math.abs(action.lines.reduce((sum, line) => sum + line.debit - line.credit, 0)) < 0.005)).toBe(true);
  });

  it("reverses and reposts the own-truck freight reclassification when its amount changes", () => {
    const original = bill({ ownTruckFreight: "12000", ownTruckFreightVoucherId: "JV-TRUCK-1" });
    original.voucherSignature = billVoucherSignature(original, "ABC Stones", "BP-2026-0001");
    const changed = { ...original, ownTruckFreight: "15000" };
    const actions = planPhase2Vouchers(
      { ...empty(), supplierBills: [original] },
      { ...empty(), supplierBills: [changed] },
    );
    expect(actions.filter(action => action.kind === "own-truck-freight").map(action => [action.action, action.existingVoucherId, action.amount])).toEqual([
      ["reverse", "JV-TRUCK-1", 12000],
      ["post", undefined, 15000],
    ]);
    actions.filter(action => action.kind === "own-truck-freight").forEach(action => balanced(action.lines));
  });

  it("posts bill JV with ITC split plus TDS entry for a newly added bill", () => {
    const actions = planPhase2Vouchers(empty(), { ...empty(), supplierBills: [bill()] });
    expect(actions.map(a => a.kind)).toEqual(["bill", "tds"]);
    expect(actions.every(a => a.action === "post" && a.refKey === "bill:inv-9")).toBe(true);
    const [billAction, tdsAction] = actions;
    expect(billAction.amount).toBe(12400);
    expect(billAction.lines).toEqual([
      { account: "Inventory / Purchase", debit: 10600, credit: 0 },
      { account: "GST Input Credit", debit: 1800, credit: 0 },
      { account: "Accounts Payable - ABC Stones", debit: 0, credit: 12400 },
    ]);
    expect(tdsAction.amount).toBe(100);
    expect(tdsAction.lines).toEqual([
      { account: "Accounts Payable - ABC Stones", debit: 100, credit: 0 },
      { account: "TDS Payable", debit: 0, credit: 100 },
    ]);
    actions.forEach(a => balanced(a.lines));
  });

  it("keeps blocked or non-recoverable GST outside inventory landed cost", () => {
    const actions = planPhase2Vouchers(empty(), { ...empty(), supplierBills: [bill({ itcEligible: false })] });
    const billAction = actions.find(action => action.kind === "bill");
    expect(billAction?.lines).toEqual([
      { account: "Inventory / Purchase", debit: 10600, credit: 0 },
      { account: "Non-recoverable GST Expense", debit: 1800, credit: 0 },
      { account: "Accounts Payable - ABC Stones", debit: 0, credit: 12400 },
    ]);
    if (billAction) balanced(billAction.lines);
  });

  it("splits transporter freight into its own JV when freight is transporter_bill", () => {
    const actions = planPhase2Vouchers(empty(), { ...empty(), supplierBills: [bill({ freightMode: "transporter_bill", transporterName: "XYZ Transport", transporterBillNo: "TB-1" })] });
    expect(actions.map(a => a.kind)).toEqual(["bill", "transporter", "tds"]);
    const transporter = actions[1];
    expect(transporter.amount).toBe(600);
    expect(transporter.party).toBe("XYZ Transport");
    expect(actions[0].amount).toBe(11800);
    actions.forEach(a => balanced(a.lines));
  });

  it("reverses removed bills that carry voucher ids and ignores removed bills without ids", () => {
    const stamped = bill({ accountingVoucherId: "JV-0001", tdsVoucherId: "JV-0002" });
    const reverses = planPhase2Vouchers({ ...empty(), supplierBills: [stamped] }, empty());
    expect(reverses.map(a => [a.kind, a.action, a.existingVoucherId])).toEqual([
      ["bill", "reverse", "JV-0001"],
      ["tds", "reverse", "JV-0002"],
    ]);
    expect(planPhase2Vouchers({ ...empty(), supplierBills: [bill()] }, empty())).toEqual([]);
  });

  it("does nothing for unchanged bills that already carry voucher ids", () => {
    const stamped = bill({ accountingVoucherId: "JV-0001", tdsVoucherId: "JV-0002" });
    expect(planPhase2Vouchers({ ...empty(), supplierBills: [stamped] }, { ...empty(), supplierBills: [stamped] })).toEqual([]);
  });

  it("backfills only the missing voucher kinds on legacy bills", () => {
    const legacy = bill({ accountingVoucherId: "JV-0001" });
    const actions = planPhase2Vouchers({ ...empty(), supplierBills: [legacy] }, { ...empty(), supplierBills: [legacy] });
    expect(actions.map(a => a.kind)).toEqual(["tds"]);
    expect(actions[0].action).toBe("post");
  });

  it("reverses and reposts all bill vouchers when a stamped bill changes", () => {
    const supplier = "ABC Stones", pid = "BP-2026-0001";
    const original = bill({ accountingVoucherId: "JV-0001", tdsVoucherId: "JV-0002" });
    original.voucherSignature = billVoucherSignature(original, supplier, pid);
    expect(planPhase2Vouchers({ ...empty(), supplierBills: [original] }, { ...empty(), supplierBills: [original] })).toEqual([]);

    const changed = { ...original, taxableAmount: "12000", accountingVoucherId: "JV-0001", tdsVoucherId: "JV-0002" };
    const actions = planPhase2Vouchers({ ...empty(), supplierBills: [original] }, { ...empty(), supplierBills: [changed] });
    expect(actions.map(a => [a.kind, a.action, a.existingVoucherId])).toEqual([
      ["bill", "reverse", "JV-0001"], ["tds", "reverse", "JV-0002"],
      ["bill", "post", undefined], ["tds", "post", undefined],
    ]);
    expect(actions.slice(2).map(a => a.amount)).toEqual([14760, 120]);
  });

  it("reverses and reposts an edited purchase return voucher", () => {
    const oldReturn = { id: "RET-EDIT", date: "2026-01-05", blockId: "B1", weightTon: "2", amount: "2000", reason: "Broken block", accountingVoucherId: "JV-RET-OLD" };
    const nextReturn = { ...oldReturn, weightTon: "3", amount: "3000" };
    const actions = planPhase2Vouchers({ ...empty(), purchaseReturns: [oldReturn] }, { ...empty(), purchaseReturns: [nextReturn] });
    expect(actions.map(action => [action.kind, action.action, action.existingVoucherId, action.amount])).toEqual([
      ["return", "reverse", "JV-RET-OLD", 2000],
      ["return", "post", undefined, 3000],
    ]);
  });

  it("reverses and reposts an edited supplier note voucher", () => {
    const oldNote = { id: "NOTE-EDIT", kind: "CREDIT" as const, number: "CN-EDIT", date: "2026-01-06", amount: "1000", reason: "Credit", accountingVoucherId: "JV-NOTE-OLD" };
    const nextNote = { ...oldNote, amount: "1500" };
    const actions = planPhase2Vouchers({ ...empty(), supplierNotes: [oldNote] }, { ...empty(), supplierNotes: [nextNote] });
    expect(actions.map(action => [action.kind, action.action, action.existingVoucherId, action.amount])).toEqual([
      ["credit-note", "reverse", "JV-NOTE-OLD", 1000],
      ["credit-note", "post", undefined, 1500],
    ]);
  });

  it("posts return, credit-note and debit-note specs with the correct AP direction", () => {
    const ret = { id: "RET-9", date: "2026-01-11", blockId: "B1", weightTon: "1", amount: "1500", reason: "Damage" };
    const credit = { id: "NOTE-9", kind: "CREDIT" as const, number: "CN-9", date: "2026-01-12", amount: "700", reason: "Rate diff" };
    const debit = { id: "NOTE-10", kind: "DEBIT" as const, number: "DN-9", date: "2026-01-12", amount: "300", reason: "Shortage" };
    const actions = planPhase2Vouchers(empty(), { ...empty(), purchaseReturns: [ret], supplierNotes: [credit, debit] });
    expect(actions.map(a => a.kind)).toEqual(["return", "credit-note", "debit-note"]);
    const [retAction, creditAction, debitAction] = actions;
    expect(retAction.lines).toEqual([
      { account: "Accounts Payable - ABC Stones", debit: 1500, credit: 0 },
      { account: "Inventory / Purchase", debit: 0, credit: 1500 },
    ]);
    expect(creditAction.lines[0]).toEqual({ account: "Accounts Payable - ABC Stones", debit: 700, credit: 0 });
    expect(debitAction.lines[1]).toEqual({ account: "Accounts Payable - ABC Stones", debit: 0, credit: 300 });
    actions.forEach(a => balanced(a.lines));
    const reverses = planPhase2Vouchers({ ...empty(), purchaseReturns: [{ ...ret, accountingVoucherId: "JV-0009" }] }, empty());
    expect(reverses.map(a => [a.kind, a.action, a.existingVoucherId])).toEqual([["return", "reverse", "JV-0009"]]);
  });
});


describe("supplier bill voucher reference persistence", () => {
  it("updates and clears voucher references on a legacy single supplier bill", () => {
    const legacy: Phase2PurchaseDraft = { ...draft(), supplierBills: undefined, supplierBill: { invoiceNo: "INV-LEGACY" } };
    const posted = setDraftBillVoucherReference(legacy, "inv-legacy", "accountingVoucherId", "JV-LEGACY");
    expect(posted.supplierBill?.accountingVoucherId).toBe("JV-LEGACY");
    const cleared = clearDraftBillVoucherReferences(posted, "INV-LEGACY");
    expect(cleared.supplierBill?.accountingVoucherId).toBeUndefined();
  });

  it("creates the legacy first-bill alias when only the multi-bill list exists", () => {
    const multi: Phase2PurchaseDraft = { ...draft(), supplierBills: [{ invoiceNo: "INV-1" }, { invoiceNo: "INV-2" }], supplierBill: undefined };
    const updated = setDraftBillVoucherReference(multi, "INV-1", "accountingVoucherId", "JV-1");
    expect(updated.supplierBill?.invoiceNo).toBe("INV-1");
    expect(updated.supplierBill?.accountingVoucherId).toBe("JV-1");
  });

  it("updates the matching bill in a multi-bill draft and keeps the first legacy alias synchronized", () => {
    const multi: Phase2PurchaseDraft = {
      ...draft(),
      supplierBills: [{ invoiceNo: "INV-1" }, { invoiceNo: "INV-2" }],
      supplierBill: { invoiceNo: "INV-1" },
    };
    const updated = setDraftBillVoucherReference(multi, "INV-2", "tdsVoucherId", "TDS-2");
    expect(updated.supplierBills?.[1]?.tdsVoucherId).toBe("TDS-2");
    expect(updated.supplierBill?.tdsVoucherId).toBeUndefined();
    const updatedFirst = setDraftBillVoucherReference(updated, "INV-1", "accountingVoucherId", "JV-1");
    expect(updatedFirst.supplierBill?.accountingVoucherId).toBe("JV-1");
    expect(updatedFirst.supplierBills?.[0]?.accountingVoucherId).toBe("JV-1");
  });
});
