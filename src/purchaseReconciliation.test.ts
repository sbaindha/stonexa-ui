import { describe, expect, it } from "vitest";
import { auditDuplicatePurchaseAndSupplierMappings, auditPurchaseJournalCrossReferences, buildPurchaseReconciliation, buildReconciliationExceptions, buildSupplierAdvances, buildSupplierLedgerMatches, verifyJournalBalance } from "./purchaseReconciliation";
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
      advanceAdjustments: [{ amount: "200" }],
    }]);
    expect(row.supplierPaid).toBe(500);
    expect(row.supplierOutstanding).toBe(500);
    expect(row.advanceReceived).toBe(400);
    expect(row.advanceAdjusted).toBe(200);
    expect(row.advanceAvailable).toBe(200);
    expect(row.advanceAdjustableNow).toBe(200);
  });
  it("ignores draft purchases and inwarded rows without bills", () => {
    expect(buildPurchaseReconciliation([{ status: "Draft", supplierBill: { invoiceNo: "X" } }, { status: "Inwarded" }])).toHaveLength(0);
  });

  it("detects duplicate invoices across Block and General Purchase while keeping different suppliers separate", () => {
    const block = buildPurchaseReconciliation([{ id: "B-1", status: "Inwarded", supplier: "ABC Stones", supplierBill: { invoiceNo: "INV-77", taxableAmount: "100", gstRate: "0", freight: "0", freightMode: "purchase_bill" } }]);
    const issues = auditDuplicatePurchaseAndSupplierMappings(block, [
      { id: "GP-1", supplier: " abc   stones ", invoiceNo: "inv-77", module: "General Purchase" },
      { id: "GP-2", supplier: "Other Supplier", invoiceNo: "INV-77", module: "General Purchase" },
    ], []);
    expect(issues.filter(issue => issue.issue.includes("Duplicate supplier invoice"))).toHaveLength(2);
    expect(issues.some(issue => issue.purchaseId === "GP-2")).toBe(false);
  });

  it("detects a purchase journal posted to the wrong supplier account", () => {
    const block = buildPurchaseReconciliation([{ id: "B-2", status: "Inwarded", supplier: "Correct Supplier", supplierBill: { invoiceNo: "INV-2", taxableAmount: "100", gstRate: "0", freight: "0", freightMode: "purchase_bill" } }]);
    const journalEntry: JournalEntry = { id: "JV-WRONG", sourceId: "B-2", sourceModule: "purchase", type: "PURCHASE", date: "2026-01-01", description: "Purchase", createdAt: "2026-01-01T00:00:00.000Z", lines: [{ account: "Inventory", debit: 100, credit: 0 }, { account: "Accounts Payable - Wrong Supplier", debit: 0, credit: 100 }] };
    const issues = auditDuplicatePurchaseAndSupplierMappings(block, [], [journalEntry]);
    expect(issues).toHaveLength(1);
    expect(issues[0].issue).toContain("Supplier account mapping mismatch");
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
      { status: "Draft", supplier: "ABC Stones", payments: [{ amount: "400", isAdvance: true }], advanceAdjustments: [{ amount: "150" }, { amount: "50", reversedAt: "2026-01-05" }] },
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
  it("includes General Purchase bill, return and payment postings in supplier-level reconciliation", () => {
    const generalRows = [{
      supplier: "Test Supplier", billCredits: 2360, reversalDebits: 0, reversalCredits: 0,
      purchaseReturnDebits: 472, paymentDebits: 0, advanceAdjustments: 0, netPayable: 1888, entries: 2,
    }];
    const generalJournal: JournalEntry[] = [
      { id: "JV-2026-0001", sourceId: "GENERAL-PURCHASE:GP-1", sourceModule: "general-purchase", type: "PURCHASE", date: "2026-12-31", description: "General purchase TEST-001: Bearing", createdAt: "2026-12-31T00:00:00.000Z", lines: [{ account: "Inventory", debit: 2000, credit: 0 }, { account: "Input GST", debit: 360, credit: 0 }, { account: "Accounts Payable - Test Supplier", debit: 0, credit: 2360 }] },
      { id: "PRV-2026-0001", sourceId: "GENERAL-PURCHASE-RETURN:GP-1:RET-1", sourceModule: "general-purchase", type: "PURCHASE_RETURN", date: "2026-12-31", description: "Purchase return TEST-001: 2 Nos Bearing", createdAt: "2026-12-31T00:00:00.000Z", lines: [{ account: "Accounts Payable - Test Supplier", debit: 472, credit: 0 }, { account: "Inventory", debit: 0, credit: 400 }, { account: "Input GST", debit: 0, credit: 72 }] },
    ];
    const matches = buildSupplierLedgerMatches([], generalJournal, [], generalRows);
    expect(matches[0]).toMatchObject({ supplier: "Test Supplier", billPayable: 2360, billPaid: 472, billOutstanding: 1888, ledgerNet: 1888, difference: 0, matched: true });
  });

  it("does not include unrelated JV/PY/RV module-ledger vouchers in purchase comparison", () => {
    const unrelatedModuleRow = ["2026-01-01", "Shree Granite Suppliers (Creditor)", "—", "₹4,80,000.00", "₹4,80,000.00", "Pending", "JV-UNRELATED", "480000"];
    const matches = buildSupplierLedgerMatches(rows, journal, [unrelatedModuleRow]);
    expect(matches.find(m => m.supplier === "Shree Granite Suppliers")).toBeUndefined();
  });

  it("flags duplicate readable journal document numbers even when entries balance", () => {
    const first: JournalEntry = { id: "JV-ID-1", documentNo: "JV-2026-0042", sourceId: "SRC-1", sourceModule: "accounting", type: "JOURNAL", date: "2026-12-31", description: "First", createdAt: "2026-12-31T00:00:00.000Z", lines: [{ account: "Expense", debit: 100, credit: 0 }, { account: "Cash", debit: 0, credit: 100 }] };
    const second: JournalEntry = { ...first, id: "JV-ID-2", sourceId: "SRC-2", description: "Second" };
    const result = verifyJournalBalance([first, second]);
    expect(result.integrityIssues.some(issue => issue.issue === "Duplicate document number: JV-2026-0042")).toBe(true);
    expect(result.balanced).toBe(false);
  });

  it("detects duplicate source postings, missing reversal targets and double reversals", () => {
    const original: JournalEntry = { id: "JV-DUP", sourceId: "PURCHASE-1", sourceModule: "purchase", type: "PURCHASE", date: "2026-01-01", description: "Purchase", createdAt: "2026-01-01T00:00:00.000Z", lines: [{ account: "Inventory", debit: 100, credit: 0 }, { account: "Accounts Payable - ABC", debit: 0, credit: 100 }] };
    const duplicate: JournalEntry = { ...original, id: "JV-DUP-2" };
    const reversal: JournalEntry = { id: "RV-1", sourceId: "PURCHASE-1:REV:JV-DUP", sourceModule: "purchase", type: "REVERSAL", date: "2026-01-02", description: "Reversal", createdAt: "2026-01-02T00:00:00.000Z", reverses: "JV-DUP", lines: [{ account: "Inventory", debit: 0, credit: 100 }, { account: "Accounts Payable - ABC", debit: 100, credit: 0 }] };
    const secondReversal: JournalEntry = { ...reversal, id: "RV-2", sourceId: "PURCHASE-1:REV:JV-DUP-2" };
    const missingTarget: JournalEntry = { ...reversal, id: "RV-3", sourceId: "MISSING:REV", reverses: "NOT-FOUND" };
    const result = verifyJournalBalance([original, duplicate, reversal, secondReversal, missingTarget]);
    expect(result.integrityIssues.map(issue => issue.issue)).toContain("Duplicate or missing source posting reference");
    expect(result.integrityIssues.map(issue => issue.issue)).toContain("Original journal entry has multiple reversals");
    expect(result.integrityIssues.map(issue => issue.issue)).toContain("Reversal is missing its original journal entry");
    expect(result.balanced).toBe(false);
    expect(buildReconciliationExceptions([], [], result).length).toBeGreaterThanOrEqual(3);
  });


  it("flags missing purchase journal links and purchase payable amount mismatches", () => {
    const purchaseRows = buildPurchaseReconciliation([
      { id: "P-MISSING", status: "Inwarded", supplier: "Missing Supplier", supplierBill: { invoiceNo: "MISS-1", taxableAmount: "1000", gstRate: "0", freight: "0", freightMode: "purchase_bill" } },
      { id: "P-MISMATCH", status: "Inwarded", supplier: "Mismatch Supplier", supplierBill: { invoiceNo: "MIS-2", taxableAmount: "2000", gstRate: "0", freight: "0", freightMode: "purchase_bill" } },
    ]);
    const linkedJournal: JournalEntry = { id: "JV-MIS", sourceId: "P-MISMATCH", sourceModule: "purchase", type: "PURCHASE", date: "2026-01-01", description: "Purchase MIS-2", createdAt: "2026-01-01T00:00:00.000Z", lines: [{ account: "Inventory", debit: 2000, credit: 0 }, { account: "Accounts Payable - Mismatch Supplier", debit: 0, credit: 1900 }] };
    const issues = auditPurchaseJournalCrossReferences(purchaseRows, [linkedJournal]);
    expect(issues.some(issue => issue.purchaseId === "P-MISSING" && issue.issue.includes("Missing purchase journal"))).toBe(true);
    expect(issues.some(issue => issue.purchaseId === "P-MISMATCH" && issue.issue.includes("payable mismatch"))).toBe(true);
  });
  it("links Block Purchase supplier and transporter voucher IDs to journal payables", () => {
    const [row] = buildPurchaseReconciliation([{
      id: "BP-REF-1", status: "Inwarded", supplier: "ABC Stones",
      supplierBill: {
        invoiceNo: "INV-REF-1", taxableAmount: "1000", gstRate: "0", freight: "100",
        freightMode: "transporter_bill", transporterName: "Fast Freight", transporterBillNo: "TR-REF-1",
        accountingVoucherId: "JV-SUP-1", transporterVoucherId: "JV-TR-1",
      },
      payments: [{ amount: "200", accountingVoucherId: "PV-SUP-1" }],
      transporterPayments: [{ amount: "40", accountingVoucherId: "PV-TR-1" }],
    }]);
    const journal: JournalEntry[] = [
      { id: "J-1", sourceId: "JV-SUP-1", sourceModule: "blockPurchase", type: "SUPPLIER_BILL", date: "2026-12-31", description: "Supplier bill", createdAt: "2026-12-31T00:00:00.000Z", lines: [{ account: "Inventory", debit: 1000, credit: 0 }, { account: "Accounts Payable - ABC Stones", debit: 0, credit: 1000 }] },
      { id: "J-2", sourceId: "PV-SUP-1", sourceModule: "blockPurchase", type: "Supplier payment", date: "2026-12-31", description: "Supplier payment", createdAt: "2026-12-31T00:00:00.000Z", lines: [{ account: "Accounts Payable - ABC Stones", debit: 200, credit: 0 }, { account: "Cash & Bank", debit: 0, credit: 200 }] },
      { id: "J-3", sourceId: "JV-TR-1", sourceModule: "blockPurchase", type: "TRANSPORTER_BILL", date: "2026-12-31", description: "Transporter bill", createdAt: "2026-12-31T00:00:00.000Z", lines: [{ account: "Freight Expense", debit: 100, credit: 0 }, { account: "Accounts Payable - Fast Freight", debit: 0, credit: 100 }] },
      { id: "J-4", sourceId: "PV-TR-1", sourceModule: "blockPurchase", type: "Transporter payment", date: "2026-12-31", description: "Transporter payment", createdAt: "2026-12-31T00:00:00.000Z", lines: [{ account: "Accounts Payable - Fast Freight", debit: 40, credit: 0 }, { account: "Cash & Bank", debit: 0, credit: 40 }] },
    ];
    expect(row.journalSourceIds).toEqual(["JV-SUP-1", "PV-SUP-1"]);
    expect(row.transporterJournalSourceIds).toEqual(["JV-TR-1", "PV-TR-1"]);
    expect(auditPurchaseJournalCrossReferences([row], journal)).toEqual([]);
    const wrongSupplier = journal.map(entry => entry.id === "J-1"
      ? { ...entry, lines: [{ account: "Inventory", debit: 1000, credit: 0 }, { account: "Accounts Payable - Wrong Supplier", debit: 0, credit: 1000 }] }
      : entry);
    expect(auditDuplicatePurchaseAndSupplierMappings([row], [], wrongSupplier).some(issue => issue.issue.includes("Supplier account mapping mismatch"))).toBe(true);
  });

});
