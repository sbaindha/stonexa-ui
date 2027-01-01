import { describe, expect, it } from "vitest";
import { createJournalEntry, postJournalEntry, readJournal } from "./erpTransactions";
import { reconcileProductionCostVouchers } from "./productionCostReconciliation";

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; }, clear: () => values.clear(),
    getItem: key => values.get(key) ?? null, key: index => [...values.keys()][index] ?? null,
    removeItem: key => { values.delete(key); }, setItem: (key, value) => { values.set(key, String(value)); },
  } as Storage;
}
function post(storageRef: Storage, input: Parameters<typeof createJournalEntry>[0]) {
  postJournalEntry(storageRef, createJournalEntry(input));
}
const date = "2027-01-01";

describe("production source voucher reconciliation", () => {
  it("reclassifies posted source expenses against Production Cost Clearing without adding expense", () => {
    const s = storage();
    post(s, { sourceId: "JOB-1:PRODUCTION-COMPLETION", sourceModule: "production", type: "PRODUCTION_COMPLETION", date,
      description: "Production completion JOB-1", lines: [
        { account: "Inventory - Finished Slabs", debit: 900, credit: 0 },
        { account: "Production Loss Expense", debit: 100, credit: 0 },
        { account: "Inventory - Raw Blocks", debit: 0, credit: 700 },
        { account: "Production Cost Clearing", debit: 0, credit: 300 },
      ] });
    const source = createJournalEntry({ sourceId: "EXP-1", sourceModule: "accounting", type: "EXPENSE", date,
      description: "Cutting machine service", lines: [
        { account: "Cutting Machine Expense", debit: 180, credit: 0 },
        { account: "Cash / Bank", debit: 0, credit: 180 },
      ] });
    postJournalEntry(s, source);
    const result = reconcileProductionCostVouchers(s, "JOB-1", [
      { voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 180 },
    ]);
    expect(result.reconciledAmount).toBe(180);
    expect(result.remainingClearingCredit).toBe(120);
    const rows = readJournal(s);
    const recon = rows.find(row => row.type === "PRODUCTION_COST_RECONCILIATION")!;
    expect(recon.lines).toEqual([
      { account: "Production Cost Clearing", debit: 180, credit: 0 },
      { account: "Cutting Machine Expense", debit: 0, credit: 180 },
    ]);
    expect(rows.filter(row => row.sourceId === "EXP-1")).toHaveLength(1);
  });

  it("rejects allocations above the remaining source voucher debit", () => {
    const s = storage();
    post(s, { sourceId: "JOB-2:PRODUCTION-COMPLETION", sourceModule: "production", type: "PRODUCTION_COMPLETION", date,
      description: "Production completion JOB-2", lines: [
        { account: "Inventory - Finished Slabs", debit: 100, credit: 0 },
        { account: "Inventory - Raw Blocks", debit: 0, credit: 50 },
        { account: "Production Cost Clearing", debit: 0, credit: 50 },
      ] });
    const source = createJournalEntry({ sourceId: "EXP-2", sourceModule: "accounting", type: "EXPENSE", date,
      description: "Power bill", lines: [{ account: "Electricity Expense", debit: 40, credit: 0 }, { account: "Cash / Bank", debit: 0, credit: 40 }] });
    postJournalEntry(s, source);
    expect(() => reconcileProductionCostVouchers(s, "JOB-2", [
      { voucherJournalId: source.id, account: "Electricity Expense", amount: 45 },
    ])).toThrow(/exceeds the remaining debit/);
  });

  it("rejects duplicate reconciliation and amounts above clearing credit", () => {
    const s = storage();
    post(s, { sourceId: "JOB-3:PRODUCTION-COMPLETION", sourceModule: "production", type: "PRODUCTION_COMPLETION", date,
      description: "Production completion JOB-3", lines: [
        { account: "Inventory - Finished Slabs", debit: 100, credit: 0 },
        { account: "Inventory - Raw Blocks", debit: 0, credit: 80 },
        { account: "Production Cost Clearing", debit: 0, credit: 20 },
      ] });
    const source = createJournalEntry({ sourceId: "EXP-3", sourceModule: "accounting", type: "EXPENSE", date,
      description: "Labour", lines: [{ account: "Labour Expense", debit: 30, credit: 0 }, { account: "Cash / Bank", debit: 0, credit: 30 }] });
    postJournalEntry(s, source);
    expect(() => reconcileProductionCostVouchers(s, "JOB-3", [
      { voucherJournalId: source.id, account: "Labour Expense", amount: 25 },
    ])).toThrow(/cannot exceed/);
    const first = reconcileProductionCostVouchers(s, "JOB-3", [{ voucherJournalId: source.id, account: "Labour Expense", amount: 10 }]);
    expect(first.remainingClearingCredit).toBe(10);
    const second = reconcileProductionCostVouchers(s, "JOB-3", [{ voucherJournalId: source.id, account: "Labour Expense", amount: 10 }]);
    expect(second.remainingClearingCredit).toBe(0);
    expect(() => reconcileProductionCostVouchers(s, "JOB-3", [
      { voucherJournalId: source.id, account: "Labour Expense", amount: 1 },
    ])).toThrow(/no remaining credit/);
  });

  it("prevents the same source voucher debit from being allocated to a second production job", () => {
    const s = storage();
    for (const jobId of ["JOB-A", "JOB-B"]) post(s, {
      sourceId: `${jobId}:PRODUCTION-COMPLETION`, sourceModule: "production", type: "PRODUCTION_COMPLETION", date,
      description: `Production completion ${jobId}`, lines: [
        { account: "Inventory - Finished Slabs", debit: 100, credit: 0 },
        { account: "Inventory - Raw Blocks", debit: 0, credit: 50 },
        { account: "Production Cost Clearing", debit: 0, credit: 50 },
      ],
    });
    const source = createJournalEntry({ sourceId: "EXP-SHARED", sourceModule: "accounting", type: "EXPENSE", date,
      description: "Shared labour bill", lines: [{ account: "Labour Expense", debit: 30, credit: 0 }, { account: "Cash / Bank", debit: 0, credit: 30 }] });
    postJournalEntry(s, source);
    reconcileProductionCostVouchers(s, "JOB-A", [{ voucherJournalId: source.id, account: "Labour Expense", amount: 20 }]);
    expect(() => reconcileProductionCostVouchers(s, "JOB-B", [
      { voucherJournalId: source.id, account: "Labour Expense", amount: 15 },
    ])).toThrow(/remaining debit/);
    const allowed = reconcileProductionCostVouchers(s, "JOB-B", [
      { voucherJournalId: source.id, account: "Labour Expense", amount: 10 },
    ]);
    expect(allowed.reconciledAmount).toBe(10);
  });
});
