export type AdvancePaymentLike = { amount?: string | number; isAdvance?: boolean };
export type AdvanceAdjustmentLike = { amount?: string | number; date?: string; notes?: string; reversedAt?: string };

const positiveMoney = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round((parsed + Number.EPSILON) * 100) / 100 : 0;
};

/** Calculates advance received, allocated and still available without changing payment totals. */
export function calculateAdvanceBalances(
  payments: AdvancePaymentLike[] = [],
  adjustments: AdvanceAdjustmentLike[] = [],
  supplierPayable = Number.POSITIVE_INFINITY,
  nonAdvancePayments = 0,
): { received: number; adjusted: number; available: number; adjustableNow: number } {
  const received = Math.round(payments.filter(payment => payment.isAdvance).reduce((sum, payment) => sum + positiveMoney(payment.amount), 0) * 100) / 100;
  const adjusted = Math.round(adjustments.filter(adjustment => !adjustment.reversedAt).reduce((sum, adjustment) => sum + positiveMoney(adjustment.amount), 0) * 100) / 100;
  const available = Math.max(0, Math.round((received - adjusted) * 100) / 100);
  const payableCapacity = Number.isFinite(supplierPayable)
    ? Math.max(0, Math.round((supplierPayable - positiveMoney(nonAdvancePayments) - adjusted) * 100) / 100)
    : available;
  return { received, adjusted, available, adjustableNow: Math.min(available, payableCapacity) };
}

export function isValidAdvanceAdjustment(amount: unknown, adjustableNow: number): boolean {
  const value = Number(amount);
  return Number.isFinite(value) && value > 0 && value <= adjustableNow + 0.005;
}

/** Blocks re-saving the same active adjustment (date, amount and notes). */
export function hasDuplicateAdvanceAdjustment(
  adjustments: AdvanceAdjustmentLike[] = [],
  candidate: { date: string; amount: string | number; notes?: string },
): boolean {
  const key = (date: string | undefined, amount: string | number | undefined, notes: string | undefined) =>
    `${(date || "").trim()}::${positiveMoney(amount).toFixed(2)}::${(notes || "").trim().toLowerCase()}`;
  const target = key(candidate.date, candidate.amount, candidate.notes);
  return adjustments.some(item => !item.reversedAt && key(item.date, item.amount, item.notes) === target);
}
