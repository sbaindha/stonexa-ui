import { describe, expect, it } from "vitest";
import { accountGroupFor, canonicalAccountName } from "./accountMapping";

const chart = new Map([
  ["cash & bank", { group: "Asset", active: true }],
  ["accounts payable", { group: "Liability", active: true }],
  ["inventory", { group: "Asset", active: true }],
  ["factory expenses", { group: "Expense", active: true }],
]);

describe("account mapping", () => {
  it("canonicalises dynamic purchase journal accounts onto chart names", () => {
    expect(canonicalAccountName("Accounts Payable - ABC Stones")).toBe("Accounts Payable");
    expect(canonicalAccountName("accounts receivable - X")).toBe("Accounts Receivable");
    expect(canonicalAccountName("Expense - Fast Freight")).toBe("Factory Expenses");
    expect(canonicalAccountName("Cash / Bank")).toBe("Cash & Bank");
    expect(canonicalAccountName("Inventory / Purchase")).toBe("Inventory");
  });

  it("resolves statement groups for accounts missing from an older saved chart", () => {
    expect(accountGroupFor("GST Input Credit", chart)).toBe("Asset");
    expect(canonicalAccountName("Supplier Advances - ABC Stones")).toBe("Supplier Advances");
    expect(accountGroupFor("Supplier Advances - ABC Stones", chart)).toBe("Asset");
    expect(accountGroupFor("Input GST (ITC pending review)", chart)).toBe("Asset");
    expect(accountGroupFor("Output GST - Rajasthan", chart)).toBe("Liability");
    expect(accountGroupFor("TDS Payable", chart)).toBe("Liability");
    expect(accountGroupFor("Accounts Payable - ABC Stones", chart)).toBe("Liability");
    expect(accountGroupFor("Inventory / Purchase", chart)).toBe("Asset");
    expect(accountGroupFor("Expense - Fast Freight", chart)).toBe("Expense");
    expect(accountGroupFor("Unknown / Other", chart)).toBeNull();
  });
});
