import { isValidDateOnly } from "./blockPurchaseIntegrity";
import { isFutureDate } from "./validation";
import { createJournalEntry, type JournalEntry } from "./erpTransactions";

export type BlockPurchaseAdvanceAdjustment = {
  id: string;
  date: string;
  amount: string | number;
  notes?: string;
  accountingVoucherId?: string;
  reversedAt?: string;
};

export function createBlockPurchaseAdvanceAdjustmentEntry(
  purchaseId: string,
  supplier: string,
  billReference: string,
  adjustment: BlockPurchaseAdvanceAdjustment,
): JournalEntry {
  const amount = Number(adjustment.amount);
  const party = supplier.trim();
  if (!purchaseId.trim() || !party || !adjustment.id.trim()) throw new Error("Purchase, supplier and adjustment IDs are required.");
  if (!isValidDateOnly(adjustment.date) || isFutureDate(adjustment.date)) throw new Error("Enter a valid advance adjustment date that is not in the future.");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Advance adjustment amount must be greater than zero.");
  return createJournalEntry({
    sourceId: `BLOCK-PURCHASE-ADVANCE-ALLOCATION:${purchaseId}:${adjustment.id}`,
    sourceModule: "block-purchase",
    type: "PURCHASE_ADVANCE_ADJUSTMENT",
    date: adjustment.date,
    description: `Supplier advance adjustment payment ${adjustment.id} against bill ${billReference || purchaseId}${adjustment.notes?.trim() ? ` · ${adjustment.notes.trim()}` : ""}`,
    lines: [
      { account: `Accounts Payable - ${party}`, debit: amount, credit: 0 },
      { account: `Supplier Advances - ${party}`, debit: 0, credit: amount },
    ],
  });
}
