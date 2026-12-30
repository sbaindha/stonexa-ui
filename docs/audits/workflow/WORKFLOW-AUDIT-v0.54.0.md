# Block Purchase Workflow Audit – v0.54.0

## Scope

This release adds a guard to Supplier Bill edits so a revised bill cannot reduce the payable total below payments already recorded against that purchase.

## Change

- Added `isBillTotalSufficientForPayments(landedTotal, paidTotal, roundingTolerance)` to `src/blockPurchaseIntegrity.ts`.
- `saveBill()` now calculates the purchase's already-recorded payments and rejects a revised bill when its landed total is lower than the paid amount (with a ₹0.005 rounding tolerance).
- Added unit-test coverage for valid totals, overpaid bill revisions, rounding tolerance, and non-finite inputs.

## Workflow rules rechecked in source

1. Draft save requires a valid purchase date, supplier, granite type and negotiated rate.
2. Inward requires block dimensions and positive TON weight for every block.
3. Truck weighment must reconcile gross minus tare with allocated block weight within 0.01 TON.
4. Inward assigns permanent block IDs and checks duplicates.
5. Supplier Bill requires an inwarded purchase and unique invoice number per supplier.
6. Supplier Payment requires an inwarded purchase and saved supplier bill, and cannot exceed current outstanding.
7. Revised Supplier Bill cannot fall below payments already recorded (new in v0.54.0).
8. Inwarded purchases are protected from draft deletion and editing.

## Known limitations

- Data remains browser-local; there is no server-side transaction, multi-user locking, or authoritative accounting ledger.
- Purchase and permanent ID generation is safe only within the current browser-local dataset; concurrent users can still generate collisions after a future multi-user migration unless IDs are generated transactionally by the backend.
- No browser E2E test was run in this environment.

## Verification

- TypeScript/TSX syntax transpilation: 16 files, 0 syntax diagnostics.
- 12 direct executable assertions against the integrity helper: passed.
- `npm test`: could not run because the Vitest executable is not installed in the extracted dependency tree.
- `npm run typecheck`: blocked by incomplete `node_modules` type packages (missing React and other type definitions).
- Full Vite build, ESLint, and browser/device testing: not run.
