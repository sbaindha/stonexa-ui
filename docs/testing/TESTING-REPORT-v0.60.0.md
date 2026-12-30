# Testing Report — v0.60.0

- Source ZIP v0.59.0 extracted and inspected.
- Added dedicated ledger screen and wired it to the existing `ledger` navigation page.
- Confirmed ledger source key matches the purchase workspace key: `stonexa-block-purchase-drafts-v1`.
- Confirmed freight routing is mutually exclusive by `freightMode` in the ledger projection.
- Added CSV export, filters, summary totals and per-creditor running balances.

## Not yet verified
- TypeScript/Vitest/production build were not run in this environment; dependency installation/build status is not asserted.
- Browser UI and CSV download require manual runtime verification.
