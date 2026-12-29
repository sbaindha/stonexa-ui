# Stonexa UI v0.55.0 — Vehicle/Trip-wise Block Landed Cost

## Implemented
- Added vehicle/trip number to the Block Purchase draft.
- Added a trip-level shared-cost allocation calculation. Freight, loading, royalty and other direct expenses are pooled and allocated across the blocks in the purchase by TON weight.
- Added per-block landed cost and landed cost per TON preview in the Supplier Bill screen.
- Added freight billing mode: included in Purchase Bill or separate Transporter Bill. Separate freight requires a transporter bill number and is excluded from the supplier invoice amount, while remaining included once in the trip landed-cost pool and combined outstanding.
- Paise rounding remainder is assigned to the final block so allocated expenses reconcile exactly to the entered shared-cost pool.
- Existing saved drafts remain compatible: missing vehicle number and freight mode default safely.

## Allocation rule
For each purchase/trip: `block share = trip shared expenses × block TON / total TON in that trip`.
`block landed cost = block TON × negotiated rate + allocated trip expense`.
GST is displayed separately and is not included in the per-block shared-expense pool by this preview.

## Scope / limitation
This frontend demo currently models one vehicle/trip per purchase record. If one purchase is transported by multiple vehicles, create separate purchase records per trip until multi-trip grouping is implemented. This is browser-local UI/calculation only; it does not create accounting entries, transporter ledger postings, or backend stock transactions.

## Validation
- TypeScript syntax transpilation passed for changed TypeScript files.
- Direct runtime assertions passed for 3-block weight-based allocation, exact shared-cost reconciliation, and missing-weight rejection.
- Vitest suite could not run because the local `vitest` executable is unavailable in this environment.
- Full project typecheck, lint, production build, and browser E2E were not run.
