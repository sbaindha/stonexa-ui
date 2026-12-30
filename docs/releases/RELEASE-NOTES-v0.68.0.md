# STONEXA v0.68.0 – Supplier Advance Adjustment

## Implemented
- Supplier payments recorded before a supplier bill are identified as advances.
- When the first supplier bill is saved, legacy pre-bill payments on that purchase are migrated as advance payments.
- Added partial advance-adjustment records with date, amount, notes and created-at metadata.
- Added adjustment reversal with retained original history and reversal timestamp.
- Shows advance received, already adjusted, remaining available and currently adjustable amounts.
- Prevents duplicate adjustments and adjustments above the remaining advance or bill capacity.
- Prevents reducing/removing an advance payment below the amount already allocated.
- Adjustment is an allocation record only; it does not create a second cash payment or duplicate voucher.
- Added unit tests for advance balance calculation and adjustment validation.

## Important limitations
- This release remains a browser-local frontend workflow. It does not provide server-side enforcement, cross-device synchronization, PostgreSQL transactions or production accounting controls.
- The existing payment/voucher posting architecture is not a production-grade advance subledger. Validate the accounting treatment with the finance owner before production use.
- Existing pre-bill payment records are classified as advances when their first supplier bill is saved. Records already linked to a bill are not reclassified.

## Verification
- Automated build/test status is pending because dependency installation timed out in the execution environment.
