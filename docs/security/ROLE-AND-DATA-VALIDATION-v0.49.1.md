# Stonexa v0.49.1 – Role and Data Validation

## Changes
- Added handler-level permission checks to Purchase Draft save, Supplier Bill save, and Supplier Payment save.
- Added eligibility checks: supplier bills and payments can only be opened/saved for inwarded purchases; payment also requires a saved supplier bill.
- Added payment date format and payment-mode validation, in addition to positive amount and outstanding-balance checks.
- Supplier-wise report groups supplier names case-insensitively while retaining the first entered display spelling.
- Extended `canDo` role tests for purchase add permissions (Owner allowed; Supervisor and Worker denied under the current policy).

## Important workflow behavior
- Purchase Inward remains separately permission-gated (`approve`), and is not triggered by saving a draft.
- Browser-local storage remains the only persistence layer. This release does not post stock, supplier bills, or payments to a backend/accounting ledger.
