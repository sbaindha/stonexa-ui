# Testing Report — v0.63.0

## Source inspection
- Inspected the latest uploaded `stonexa-ui (2)(1).zip` (260,100 bytes), which contains package version 0.62.0.
- Confirmed the purchase data shape in `BlockPurchase.tsx`: `supplierBill`, `payments`, and `transporterPayments`.
- Confirmed the existing creditor ledger's undefined `filtered` variable is absent in this latest upload; KPI footnotes use `visibleEntries`.

## Added automated tests
`src/purchaseReconciliation.test.ts` covers:
1. Supplier and transporter payable/payment separation.
2. Freight included in supplier payable when freight mode is `purchase_bill`.
3. Duplicate supplier invoice and transporter bill detection.
4. Missing transporter details and overpayment warnings.
5. Exclusion of Draft and inwarded records without a saved bill.

## Execution status
- `npm ci --ignore-scripts --no-audit --no-fund`: timed out twice before dependency installation completed.
- `tsc --noEmit`: blocked by incomplete local `node_modules` type packages (missing React, React DOM and other type definitions).
- `npm test` and `npm run build`: not run because local dependencies are incomplete.
- Therefore no claim of a passing full build or test suite is made.
