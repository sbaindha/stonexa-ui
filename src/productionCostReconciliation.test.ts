import { describe, expect, it } from "vitest";
import { createJournalEntry, postJournalEntry, readJournal, reverseJournalEntry } from "./erpTransactions";
import { reconcileProductionCostVouchers } from "./productionCostReconciliation";

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; }, clear: () => values.clear(),
    getItem: key => values.get(key) ?? null, key: index => [...values.keys()][index] ?? null,
    removeItem: key => { values.delete(key); }, setItem: (key, value) => { values.set(key, String(value)); },
  } as Storage;
}
function post(s: Storage, input: Parameters<typeof createJournalEntry>[0]) {
  const entry = createJournalEntry(input);
  postJournalEntry(s, entry);
  return entry;
}
const date = "2027-01-01";
function job(s: Storage, id: string, clearing = 100) {
  post(s, { sourceId: `${id}:PRODUCTION-COMPLETION`, sourceModule: "production", type: "PRODUCTION_COMPLETION",
    date, description: `Production completion ${id}`, lines: [
      { account: "Inventory - Finished Slabs", debit: clearing + 50, credit: 0 },
      { account: "Inventory - Raw Blocks", debit: 0, credit: 50 },
      { account: "Production Cost Clearing", debit: 0, credit: clearing },
    ] });
}
function expense(s: Storage, id: string, amount = 100) {
  return post(s, { sourceId: id, sourceModule: "accounting", type: "EXPENSE", date, description: id,
    lines: [{ account: "Cutting Machine Expense", debit: amount, credit: 0 }, { account: "Cash / Bank", debit: 0, credit: amount }] });
}

describe("production source voucher reconciliation", () => {
  it("reclassifies an expense without changing the original voucher", () => {
    const s = storage(); job(s, "JOB-1"); const source = expense(s, "EXP-1", 80);
    const result = reconcileProductionCostVouchers(s, "JOB-1", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 80 }]);
    expect(result.reconciledAmount).toBe(80);
    expect(result.remainingClearingCredit).toBe(20);
    expect(readJournal(s).filter(row => row.sourceId === "EXP-1")).toHaveLength(1);
  });

  it("allows partial allocations until the production clearing credit is exhausted", () => {
    const s = storage(); job(s, "JOB-2", 20); const source = expense(s, "EXP-2", 30);
    expect(reconcileProductionCostVouchers(s, "JOB-2", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 10 }]).remainingClearingCredit).toBe(10);
    expect(reconcileProductionCostVouchers(s, "JOB-2", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 10 }]).remainingClearingCredit).toBe(0);
    expect(() => reconcileProductionCostVouchers(s, "JOB-2", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 1 }])).toThrow(/no remaining credit/);
  });

  it("prevents the same source voucher/account being over-allocated across jobs", () => {
    const s = storage(); job(s, "JOB-A", 30); job(s, "JOB-B", 30); const source = expense(s, "EXP-3", 30);
    reconcileProductionCostVouchers(s, "JOB-A", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 20 }]);
    expect(() => reconcileProductionCostVouchers(s, "JOB-B", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 15 }])).toThrow(/remaining debit/);
    expect(reconcileProductionCostVouchers(s, "JOB-B", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 10 }]).reconciledAmount).toBe(10);
  });

  it("rejects malformed allocation metadata and legacy records without allocation metadata", () => {
    const s = storage(); job(s, "JOB-4"); const source = expense(s, "EXP-4");
    const legacy = createJournalEntry({ sourceId: "PRODUCTION-COST-RECON:OLD", sourceModule: "production",
      type: "PRODUCTION_COST_RECONCILIATION", date, description: "Legacy reconciliation",
      lines: [{ account: "Production Cost Clearing", debit: 10, credit: 0 }, { account: "Cutting Machine Expense", debit: 0, credit: 10 }] });
    postJournalEntry(s, legacy);
    expect(() => reconcileProductionCostVouchers(s, "JOB-4", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 10 }])).toThrow(/legacy reconciliation/);
  });

  it("rejects corrupted allocation metadata instead of treating it as available balance", () => {
    const s = storage(); job(s, "JOB-6"); const source = expense(s, "EXP-6");
    const corrupt = createJournalEntry({ sourceId: "PRODUCTION-COST-RECON:OTHER:1", sourceModule: "production",
      type: "PRODUCTION_COST_RECONCILIATION", date,
      description: 'Corrupted [ALLOCATIONS:[{"voucherJournalId":"EXP-6","account":"Cutting Machine Expense","amount":-50}]]',
      lines: [{ account: "Production Cost Clearing", debit: 10, credit: 0 }, { account: "Cutting Machine Expense", debit: 0, credit: 10 }] });
    postJournalEntry(s, corrupt);
    expect(() => reconcileProductionCostVouchers(s, "JOB-6", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 10 }])).toThrow(/corrupted/);
  });


  it("releases source expense capacity after its voucher is reversed", () => {
    const s = storage(); job(s, "JOB-REV-SOURCE", 100); const source = expense(s, "EXP-REV-SOURCE", 50);
    postJournalEntry(s, reverseJournalEntry(source));
    expect(() => reconcileProductionCostVouchers(s, "JOB-REV-SOURCE", [
      { voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 1 },
    ])).toThrow(/remaining debit/);
  });

  it("restores clearing and source allocation capacity after a reconciliation is reversed", () => {
    const s = storage(); job(s, "JOB-REV-RECON", 100); const source = expense(s, "EXP-REV-RECON", 80);
    const first = reconcileProductionCostVouchers(s, "JOB-REV-RECON", [
      { voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 60 },
    ]);
    postJournalEntry(s, reverseJournalEntry(first.journal));
    const second = reconcileProductionCostVouchers(s, "JOB-REV-RECON", [
      { voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 80 },
    ]);
    expect(second.reconciledAmount).toBe(80);
    expect(second.remainingClearingCredit).toBe(20);
  });

  it("restores source expense capacity when a reversal is itself reversed", () => {
    const s = storage(); job(s, "JOB-REV-CHAIN-SOURCE", 100); const source = expense(s, "EXP-REV-CHAIN-SOURCE", 50);
    const reversal = reverseJournalEntry(source);
    postJournalEntry(s, reversal);
    postJournalEntry(s, reverseJournalEntry(reversal));
    const result = reconcileProductionCostVouchers(s, "JOB-REV-CHAIN-SOURCE", [
      { voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 40 },
    ]);
    expect(result.reconciledAmount).toBe(40);
  });

  it("keeps a reconciliation allocated when its reversal is reversed", () => {
    const s = storage(); job(s, "JOB-REV-CHAIN-RECON", 100); const source = expense(s, "EXP-REV-CHAIN-RECON", 100);
    const first = reconcileProductionCostVouchers(s, "JOB-REV-CHAIN-RECON", [
      { voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 60 },
    ]);
    const reversal = reverseJournalEntry(first.journal);
    postJournalEntry(s, reversal);
    postJournalEntry(s, reverseJournalEntry(reversal));
    expect(() => reconcileProductionCostVouchers(s, "JOB-REV-CHAIN-RECON", [
      { voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 50 },
    ])).toThrow(/remaining debit/);
  });

  it("rejects malformed rows, non-finite values and invalid source journals", () => {
    const s = storage(); job(s, "JOB-5"); const source = expense(s, "EXP-5");
    expect(() => reconcileProductionCostVouchers(s, "JOB-5", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: Number.NaN }])).toThrow(/positive amount/);
    expect(() => reconcileProductionCostVouchers(s, "JOB-5", [{ voucherJournalId: "missing", account: "Cutting Machine Expense", amount: 10 }])).toThrow(/posted accounting voucher/);
    expect(() => reconcileProductionCostVouchers(s, "JOB-5", [{ voucherJournalId: source.id, account: "Cutting Machine Expense", amount: 110 }])).toThrow(/remaining debit/);
  });
});
