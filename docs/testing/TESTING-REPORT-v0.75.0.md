# Stonexa ERP — Testing Report v0.75.0

**Scope:** Supervisor-gated production completion, per-item inventory movements and volume-based production cost allocation (PR #70).  
**Merge commit:** `f7a9087e005ffaf973c66cfe4cde14f5d515a3de`.

## Automated verification
- PR CI: [53083947512](https://github.com/sbaindha/stonexa-ui/actions/runs/53083947512) — success.
- Source ZIP: [53083947425](https://github.com/sbaindha/stonexa-ui/actions/runs/53083947425) — success.
- PR deployment workflow: [53083947521](https://github.com/sbaindha/stonexa-ui/actions/runs/53083947521) — success.
- TypeScript typecheck — passed.
- Vitest — 19 test files, 315 tests passed.
- ESLint — passed.
- Vite production build — passed.

## Regression coverage
- Production submission creates a pending approval without prematurely posting stock.
- Approval consumes the reserved Block and posts individual Slab and Remnant IN movements.
- Slabs remain QC Pending; usable Remnants enter Block Yard with their allocated cost.
- Block, processing and waste costs reconcile by physical volume; journal debits and credits balance.
- Rejection releases the source Block and reopens the job without inventory or journal postings.
- Missing remnant thickness and duplicate pending approval requests are rejected.

## Manual verification / limitations
- Browser-level Worker → Dashboard approval → inventory/ledger walkthrough has not been manually performed.
- Validate the 76.46 kg/cft granite density constant against each actual granite type.
- Reconcile Production Cost Clearing with actual payroll, machine, consumable and overhead cost capture.
- Validate full QC → reservation → dispatch and multi-user/cross-device behavior after backend integration.
- Main post-merge CI and GitHub Pages deployment must be checked separately from PR checks.
