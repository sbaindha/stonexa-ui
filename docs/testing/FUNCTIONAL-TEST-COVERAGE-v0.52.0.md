# Stonexa v0.52.0 – Block Purchase Calculation Coverage

## Changes
- Extracted purchase valuation, truck weighment reconciliation, supplier bill totals, outstanding balance, and payment-limit rules into `src/blockPurchaseCalculations.ts`.
- Reused these shared calculations in Block Purchase summaries, CSV export, bill/payment summaries, and truck reconciliation checks to reduce formula drift.
- Added eight focused Vitest cases in `src/blockPurchaseCalculations.test.ts`.

## Test cases authored
1. TON × negotiated rate valuation.
2. Invalid/negative valuation inputs.
3. Truck net weight reconciliation at the 0.01 TON tolerance boundary.
4. Invalid gross/tare inputs.
5. GST and separate additional expenses.
6. Negative/non-finite expense handling.
7. Outstanding balance floor at zero.
8. Payment amount within outstanding balance, including rounding tolerance.

## Verification status
- Calculation helper strict TypeScript compilation and 10 executable Node assertions: passed.
- All 14 TS/TSX source files passed syntax transpilation with zero syntax diagnostics.
- Whole-project TypeScript build, Vitest runner, ESLint, browser E2E and real-device responsive tests: not run; see `TESTING-REPORT-v0.52.0.md`.
- Storage remains browser-local; this release does not introduce backend persistence, multi-user locking, stock posting, or accounting ledger integration.
