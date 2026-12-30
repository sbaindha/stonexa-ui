# Stonexa v0.48.1 — Block Purchase Step 1 (stability refinement)

## Scope
Frontend-only refinement of the Step 1 purchase basics and negotiation draft workflow. The user's buying basis remains TON, dimensions are recorded before purchase in the next step, and the negotiated rate is captured per TON.

## Changes
- Replaced timestamp-suffix IDs with sequential yearly draft IDs (`BP-YYYY-0001`) to avoid easy same-millisecond collisions.
- Corrected the dashboard metric: it now displays average negotiated rate per TON rather than the misleading sum of rates.
- Added safe local-storage parsing and validation of persisted draft records.
- Added draft editing, search, delete confirmation, and explicit empty/no-search-result states.
- Added local-date generation that avoids UTC date rollover near midnight.
- Added keyboard Escape close, initial field focus, accessible dialog naming, responsive search/actions, and modal scroll containment.
- Added explicit browser-storage warning and retained the demo-only persistence notice.
- Added rate upper-bound and finite-number validation.

## Not included
- Individual block measurements, weighment, TON quantity, purchase amount, stock posting, supplier bills, expenses, payments, accounting or API/database integration. These remain later implementation steps.
