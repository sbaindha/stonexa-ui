# STONEXA Frontend Implementation v0.66.0

## Delivered
- Chart of Accounts workspace with unique account codes/names, account groups, opening balances and activate/deactivate control.
- Financial summary built from account opening balances and posted double-entry journal lines, including income/expense result and balance-sheet group totals.
- Browser-local bank statement line entry and amount-based candidate matching against posted journal lines. Matching is explicitly advisory and requires manual review.
- Inventory lifecycle ledger with append-only IN / OUT / ADJUST movements, item balances, required reason, and insufficient-stock guard for OUT movements.
- Multi-tab account-master conflict detection using the browser storage event, with explicit remote-version or current-tab resolution.
- Existing accounting, ledger and stock movements navigation entries now open the integrated Finance & Inventory workspace.

## Important limits
- Frontend-only browser storage; no server, bank feed, cross-device sync, or server-grade locking.
- Financial statements are management summaries, not statutory statements. Account mapping and opening balances require setup/review.
- Reconciliation suggestions are amount-based and are not proof of bank settlement.
- Existing legacy module data is not migrated automatically into the new account master or inventory movement ledger.

## Validation
- `npm ci --ignore-scripts --no-audit --no-fund` timed out in this environment.
- `npm run typecheck` could not complete because dependency installation was incomplete (missing React and other type packages).
- Production build and automated tests therefore remain unverified; run `npm ci`, `npm run typecheck`, `npm test`, `npm run lint`, and `npm run build` in an environment with a complete install.


## Finance account-master and signed amount safeguards (2027-01-01)

- Account codes and names are trimmed and compared case-insensitively with internal whitespace normalized, preventing visually duplicate master records.
- New opening balances must be finite and non-negative; blank, invalid and negative values are rejected.
- Currency formatting preserves debit/credit signs, including negative balances and signed bank statement lines, rather than displaying absolute values that can hide the direction of a balance.
- Multi-tab account conflict resolution now catches browser-storage and malformed-remote-data failures and reports them without pretending the resolution succeeded.


## Invoice and GST currency precision (2027-01-01)

- Customer receipt vouchers created from paid invoices retain the exact two-decimal invoice total; paise are no longer rounded away when the receipt is generated.
- GSTR-1 period aggregation retains paise in taxable value and GST totals, including manual GST amounts.
- Regression tests cover receipt totals and GST aggregation where the invoice tax calculation produces fractional rupees.


## Sales-order dispatch linkage (2027-01-01)

- Each newly generated dispatch record stores its originating sales-order ID, making dispatch traceable to a specific order rather than only to a customer.
- Multiple pending dispatches for the same customer are allowed when they belong to distinct linked sales orders.
- Duplicate dispatch creation for the same sales order is blocked. Legacy pending dispatches without an order link remain guarded to avoid accidental duplicate dispatches during migration.
