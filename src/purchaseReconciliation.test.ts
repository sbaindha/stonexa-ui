import { describe, expect, it } from "vitest";
import { buildPurchaseReconciliation, buildReconciliationExceptions, buildSupplierAdvances, buildSupplierLedgerMatches, verifyJournalBalance } from "./purchaseReconciliation";
import type { JournalEntry } from "./erpTransactions";

describe("purchase bill and creditor reconciliation", () => {
  it("separates supplier and transporter payables and payments", () => {
    const [row] = buildPurchaseReconciliation([{ id: "P-1", status: "Inwarded", supplier: "ABC Stones", supplierBill: { invoiceNo: "INV-1", taxableAmount: "100000", gstRate: "18", freight: "5000", freightMode: "transporter_bill", loadingExpense: "1000", royalty: "2000", otherExpense: "500", transporterName: "Fast Freight", transporterBillNo: "TR-1" }, payments: [{ amount: "50000" }], transporterPayments: [{ amount: "2000" }] }]);
    expect(row.supplierPayable).toBe(121500);
    expect(row.supplierPaid).toBe(50000);
    expect(row.supplierOutstanding).toBe(71500);
    expect(row.transporterPayable).toBe(5000);
    expect(row.transporterPaid).toBe(2000);
    expect(row.transporterOutstanding).toBe(3000);
  });
  it("shows supplier credit separately when a return is recorded after the bill is fully paid", () => {
    const [row] = buildPurchaseReconciliation([{
      id: "P-CREDIT-1", status: "Inwarded", supplier: "ABC Stones",
      supplierBill: { invoiceNo: "CREDIT-1", taxableAmount: "1000", gstRate: "0", freight: "0", freightMode: "purchase_bill" },
      payments: [{ amount: "1000" }],
      purchaseReturns: [{ amount: "250" }],
    }]);
    expect(row.supplierPayable).toBe(750);
    expect(row.supplierPaid).toBe(1000);
    expect(row.supplierOutstanding).toBe(-250);
    expect(row.supplierCredit).toBe(250);
  });
  it("includes freight in supplier payable when purchase bill mode is selected", () => {
    const [row] = buildPurchaseReconciliation([{ status: "Inwarded", supplierBill: { invoiceNo: "A", taxableAmount: "1000", gstRate: "5", freight: "100", freightMode: "purchase_bill" } }]);
    expect(row.supplierPayable).toBe(1150);
    expect(row.transporterPayable).toBe(0);
  });
  it("flags duplicate invoice/bill numbers, missing fields and overpayments", () => {
    const base = { status: "Inwarded", supplier: "ABC", supplierBill: { invoiceNo: "DUP", taxableAmount: "100", freight: "50", freightMode: "transporter_bill", transporterBillNo: "TB-1", transporterName: "Fast Freight" }, payments: [{ amount: "150" }], transporterPayments: [{ amount: "60" }] };
    const rows = buildPurchaseReconciliation([
      { ...base, id: "1" },
      { ...base, id: "2" },
      { ...base, id: "3", supplierBill: { ...base.supplierBill, invoiceNo: "OTHER", transporterBillNo: "TB-2", transporterName: "" } },
    ]);
    expect(rows[0].warnings).toContain("Duplicate supplier invoice");
    expect(rows[0].warnings).toContain("Duplicate transporter bill");
    expect(rows[0].warnings).toContain("Supplier overpayment");
    expect(rows[0].warnings).toContain("Transporter overpayment");
    expect(rows[2].warnings).toContain("Missing transporter details");
  });

  it("retains the existing payment-ledger offset while recording advance allocations", () => {
    const [row] = buildPurchaseReconciliation([{
      status: "Inwarded", supplier: "ABC",
      supplierBill: { invoiceNo: "ADV-1", taxableAmount: "1000", gstRate: "0", freight: "0", freightMode: "purchase_bill" },
      payments: [{ amount: "400", isAdvance: true }, { amount: "100", isAdvance: false }],
      advanceAdjustments: [{ amount: "200", accountingVoucherId: "AADJ-1" }],
    }]);
    expect(row.supplierPaid).toBe(300);
    expect(row.supplierOutstanding).toBe(700);
    expect(row.advanceReceived).toBe(400);
    expect(row.advanceAdjusted).toBe(200);
    expect(row.advanceAvailable).toBe(200);
    expect(row.advanceAdjustableNow).toBe(200);
  });
  it("does not treat an unallocated supplier advance as payment against the bill", () => {
    const [row] = buildPurchaseReconciliation([{
      status: "Inwarded", supplier: "ABC",
      supplierBill: { invoiceNo: "ADV-2", taxableAmount: "1000", gstRate: "0", freight: "0", freightMode: "purchase_bill" },
      payments: [{ amount: "400", isAdvance: true }, { amount: "100", isAdvance: false }],
    }]);
    expect(row.supplierPaid).toBe(100);
    expect(row.supplierOutstanding).toBe(900);
    expect(row.advanceReceived).toBe(400);
    expect(row.advanceAdjusted).toBe(0);
    expect(row.advanceAvailable).toBe(400);
  });
  it("ignores draft purchases and inwarded rows without bills", () => {
    expect(buildPurchaseReconciliation([{ status: "Draft", supplierBill: { invoiceNo: "X" } }, { status: "Inwarded" }])).toHaveLength(0);
  });
});


describe("purchase reconciliation validation hardening", () => {
  it("does not flag identical transporter bill numbers across different transporters", () => {
    const base = { status: "Inwarded", supplier: "ABC", supplierBill: { invoiceNo: "INV", taxableAmount: "1000", gstRate: "18", freight: "100", freightMode: "transporter_bill", transporterBillNo: "TR-1" } };
    const rows = buildPurchaseReconciliation([
      { ...base, id: "P-1", supplierBill: { ...base.supplierBill, transporterName: "Fast Freight" } },
      { ...base, id: "P-2", supplierBill: { ...base.supplierBill, transporterName: "Roadways Ltd" } },
    ]);
    expect(rows.every(row => !row.warnings.includes("Duplicate transporter bill"))).toBe(true);
  });
  it("flags invalid freight modes and GST rates instead of silently capping them", () => {
    const [row] = buildPurchaseReconciliation([{ status: "Inwarded", supplierBill: { invoiceNo: "INV-2", taxableAmount: "1000", gstRate: "125", freight: "500", freightMode: "unexpected" as "purchase_bill" } }]);
    expect(row.warnings).toContain("Invalid freight billing mode");
    expect(row.warnings).toContain("Invalid GST rate");
    expect(row.transporterPayable).toBe(0);
    expect(row.supplierPayable).toBe(1000);
  });
});

describe("v0.69 reconciliation closure", () => {
  const journal: JournalEntry[] = [
    { id: "JV-1", sourceId: "B-1", sourceModule: "purchase", type: "purchase", date: "2026-01-01", description: "Supplier bill ABC Stones", createdAt: "2026-01-01T00:00:00.000Z", lines: [{ account: "Inventory / Purchase", debit: 1000, credit: 0 }, { account: "Accounts Payable - ABC Stones", debit: 0, credit: 1000 }] },
    { id: "PY-1", sourceId: "P-1", sourceModule: "purchase", type: "payment", date: "2026-01-02", description: "Payment ABC Stones", createdAt: "2026-01-02T00:00:00.000Z", lines: [{ account: "Accounts Payable - ABC Stones", debit: 400, credit: 0 }, { account: "Cash / Bank", debit: 0, credit: 400 }] },
    { id: "JV-2", sourceId: "B-2", sourceModule: "purchase", type: "purchase", date: "2026-01-03", description: "Supplier bill XYZ", createdAt: "2026-01-03T00:00:00.000Z", lines: [{ account: "Inventory / Purchase", debit: 500, credit: 0 }, { account: "Accounts Payable - XYZ", debit: 0, credit: 450 }] },
  ];
  const rows = buildPurchaseReconciliation([
    { id: "P-1", status: "Inwarded", supplier: "ABC Stones", supplierBill: { invoiceNo: "I-1", taxableAmount: "1000", gstRate: "0", freight: "0", freightMode: "purchase_bill" }, payments: [{ amount: "400" }] },
    { id: "P-2", status: "Inwarded", supplier: "XYZ", supplierBill: { invoiceNo: "I-2", taxableAmount: "500", gstRate: "0", freight: "0", freightMode: "purchase_bill" } },
  ]);

  it("aggregates supplier advances across drafts, excluding reversed adjustments", () => {
    const advances = buildSupplierAdvances([
      { status: "Draft", supplier: "ABC Stones", payments: [{ amount: "400", isAdvance: true }], advanceAdjustments: [{ amount: "150", accountingVoucherId: "AADJ-1" }, { amount: "50", accountingVoucherId: "AADJ-2", reversedAt: "2026-01-05" }] },
      { status: "Inwarded", supplier: "ABC Stones", payments: [{ amount: "100", isAdvance: true }] },
      { status: "Inwarded", supplier: "No Advance", payments: [{ amount: "10" }] },
    ]);
    expect(advances).toEqual([{ supplier: "ABC Stones", purchases: 2, advanceReceived: 500, advanceAdjusted: 150, advanceAvailable: 350 }]);
  });

  it("matches supplier payable against journal ledger and flags mismatches", () => {
    const matches = buildSupplierLedgerMatches(rows, journal);
    const abc = matches.find((m) => m.supplier === "ABC Stones")!;
    const xyz = matches.find((m) => m.supplier === "XYZ")!;
    expect(abc).toMatchObject({ billPayable: 1000, billPaid: 400, billOutstanding: 600, ledgerCredit: 1000, ledgerDebit: 400, ledgerNet: 600, difference: 0, matched: true });
    expect(xyz.matched).toBe(false);
    expect(xyz.difference).toBe(-50);
  });

  it("matches supplier AP after a supplier advance is posted to the advance asset and allocated once", () => {
    const [row] = buildPurchaseReconciliation([{
      id: "BP-ADV-1", status: "Inwarded", supplier: "ABC Stones",
      supplierBill: { invoiceNo: "ADV-INV-1", taxableAmount: "1000", gstRate: "0", freight: "0", freightMode: "purchase_bill" },
      payments: [{ amount: "400", isAdvance: true }, { amount: "100", isAdvance: false }],
      advanceAdjustments: [{ amount: "200", accountingVoucherId: "AADJ-1" }],
    }]);
    const journal: JournalEntry[] = [
      { id: "JV-BILL-1", sourceId: "JV-BILL-1", sourceModule: "blockPurchase", type: "Supplier bill", date: "2026-01-01", description: "Supplier bill ADV-INV-1", createdAt: "2026-01-01T00:00:00.000Z", lines: [{ account: "Inventory / Purchase", debit: 1000, credit: 0 }, { account: "Accounts Payable - ABC Stones", debit: 0, credit: 1000 }] },
      { id: "PY-ADV-1", sourceId: "PY-ADV-1", sourceModule: "blockPurchase", type: "Block purchase supplier advance payment PAY-ADV-1", date: "2026-01-01", description: "Block purchase supplier advance payment PAY-ADV-1", createdAt: "2026-01-01T00:00:00.000Z", lines: [{ account: "Supplier Advances - ABC Stones", debit: 400, credit: 0 }, { account: "Cash / Bank", debit: 0, credit: 400 }] },
      { id: "PY-1", sourceId: "PY-1", sourceModule: "blockPurchase", type: "Block purchase payment PAY-1", date: "2026-01-02", description: "Block purchase payment PAY-1", createdAt: "2026-01-02T00:00:00.000Z", lines: [{ account: "Accounts Payable - ABC Stones", debit: 100, credit: 0 }, { account: "Cash / Bank", debit: 0, credit: 100 }] },
      { id: "AADJ-1", sourceId: "AADJ-1", sourceModule: "blockPurchase", type: "PURCHASE_ADVANCE_ADJUSTMENT", date: "2026-01-03", description: "Supplier advance adjustment payment AADJ-1", createdAt: "2026-01-03T00:00:00.000Z", lines: [{ account: "Accounts Payable - ABC Stones", debit: 200, credit: 0 }, { account: "Supplier Advances - ABC Stones", debit: 0, credit: 200 }] },
    ];
    const [match] = buildSupplierLedgerMatches([row], journal);
    expect(row).toMatchObject({ supplierPaid: 300, supplierOutstanding: 700, advanceAvailable: 200 });
    expect(match).toMatchObject({ billPayable: 1000, billPaid: 300, billOutstanding: 700, ledgerCredit: 1000, ledgerDebit: 300, ledgerNet: 700, difference: 0, matched: true });
  });
  it("includes General Purchase payment and advance-allocation journal entries in supplier matching", () => {
    const generalPurchaseEntries: JournalEntry[] = [
      {
        id: "GP-PAY-1", sourceId: "GENERAL-PURCHASE-PAYMENT:GP-1:PAY-1",
        sourceModule: "general-purchase", type: "PURCHASE_PAYMENT", date: "2026-01-04",
        description: "Supplier payment for bill GP-1 · Bank · Ref UTR-100",
        createdAt: "2026-01-04T00:00:00.000Z",
        lines: [{ account: "Accounts Payable - ABC Stones", debit: 100, credit: 0 }, { account: "Cash & Bank", debit: 0, credit: 100 }],
      },
      {
        id: "GP-ADJ-1", sourceId: "GENERAL-PURCHASE-ADVANCE-ALLOCATION:GP-1:ADJ-1",
        sourceModule: "general-purchase", type: "PURCHASE_ADVANCE_ADJUSTMENT", date: "2026-01-05",
        description: "Supplier advance adjusted against bill GP-1",
        createdAt: "2026-01-05T00:00:00.000Z",
        lines: [{ account: "Accounts Payable - ABC Stones", debit: 50, credit: 0 }, { account: "Supplier Advances - ABC Stones", debit: 0, credit: 50 }],
      },
    ];
    const [abc] = buildSupplierLedgerMatches(rows, [...journal, ...generalPurchaseEntries]);
    expect(abc).toMatchObject({
      supplier: "ABC Stones",
      ledgerCredit: 1000,
      ledgerDebit: 550,
      ledgerNet: 450,
      difference: -150,
      matched: false,
    });
  });

  it("verifies debit/credit balance and lists exceptions", () => {
    const verification = verifyJournalBalance(journal);
    expect(verification.entries).toBe(3);
    expect(verification.totalDebit).toBe(1900);
    expect(verification.totalCredit).toBe(1850);
    expect(verification.balanced).toBe(false);
    expect(verification.unbalanced).toEqual([expect.objectContaining({ id: "JV-2", difference: 50 })]);

    const exceptions = buildReconciliationExceptions(rows, buildSupplierLedgerMatches(rows, journal), verification);
    expect(exceptions.some((e) => e.issue.includes("Supplier payable vs ledger mismatch"))).toBe(true);
    expect(exceptions.some((e) => e.issue.includes("Unbalanced journal entry JV-2"))).toBe(true);
  });

  it("compares module ledger creditor rows against purchase-scoped journal entries only", () => {
    const unrelated: JournalEntry = { id: "JV-9", sourceId: "MANUAL-9", sourceModule: "accounting", type: "Supplier bill", date: "2026-01-04", description: "Supplier bill unrelated", createdAt: "2026-01-04T00:00:00.000Z", lines: [{ account: "Inventory", debit: 900, credit: 0 }, { account: "accounts payable - ABC Stones", debit: 0, credit: 900 }] };
    const moduleLedgerRows = [
      ["2026-01-01", "ABC Stones (Creditor)", "—", "₹1,000.00", "₹1,000.00", "Pending", "B-1", "1000"],
      ["2026-01-02", "ABC Stones (Creditor)", "₹400.00", "—", "₹600.00", "Pending", "P-1", "600"],
      ["2025-01-01", "ABC Stones (Creditor)", "—", "₹48,000.00", "₹48,000.00", "Pending", "", "48000"],
    ];
    const matches = buildSupplierLedgerMatches(rows, [...journal, unrelated], moduleLedgerRows);
    const abc = matches.find((m) => m.supplier === "ABC Stones")!;
    expect(abc).toMatchObject({ ledgerNet: 600, moduleLedgerNet: 600, moduleLedgerDifference: 0, moduleLedgerMatched: true });
    const exceptions = buildReconciliationExceptions(rows, matches, verifyJournalBalance([...journal, unrelated]));
    expect(exceptions.some((e) => e.issue.includes("Module ledger vs journal mismatch"))).toBe(false);

    const mismatched = buildSupplierLedgerMatches(rows, journal, [moduleLedgerRows[0]]);
    expect(buildReconciliationExceptions(rows, mismatched, verifyJournalBalance(journal)).some((e) => e.issue.includes("Module ledger vs journal mismatch (₹400.00)"))).toBe(true);
  });
});


describe("malformed journal verification", () => {
  it("reports corrupted entries as unbalanced instead of crashing", () => {
    const result = verifyJournalBalance([null, { id: "BAD-1", lines: [null, { account: 42, debit: 100, credit: 0 }] }] as never);
    expect(result.balanced).toBe(false);
    expect(result.unbalanced).toHaveLength(2);
  });
});
