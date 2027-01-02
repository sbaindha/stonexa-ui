export type GeneralPurchaseGstMode = "rate" | "manual";

/** Validate only the GST input that is active for the selected calculation mode. */
export function isValidGeneralPurchaseGstInput(
  mode: GeneralPurchaseGstMode,
  gstRate: number,
  manualGstAmount: number,
): boolean {
  if (mode === "rate") return Number.isFinite(gstRate) && gstRate >= 0 && gstRate <= 100;
  return Number.isFinite(manualGstAmount) && manualGstAmount >= 0;
}
