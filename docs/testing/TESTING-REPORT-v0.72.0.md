# Stonexa ERP — Testing Report v0.72.0

**Scope:** Approval-based positive Stock Adjustment for new Blocks and Slabs (PR #63).  
**Merge commit:** `84d499819691ba64af5231fd74de5fa10c994e90`.

## Automated verification
- PR CI: [53081645603](https://github.com/sbaindha/stonexa-ui/actions/runs/53081645603) — success.
- Source ZIP: [53081645601](https://github.com/sbaindha/stonexa-ui/actions/runs/53081645601) — success.
- PR deployment workflow: [53081645588](https://github.com/sbaindha/stonexa-ui/actions/runs/53081645588) — success.
- TypeScript typecheck — passed.
- Vitest — 18 test files, 305 tests passed.
- ESLint — passed.
- Vite production build — passed.

## Regression coverage
- New Block creation requires granite, dimensions, positive weight, location and positive cost.
- New Slab creation requires granite, dimensions, positive thickness, finish, location and positive cost.
- Duplicate item IDs are rejected.
- Approval atomically creates the inventory row, IN movement, stock register approval and approval status.
- New Block is Pending Inspection; new Slab is QC Pending and is not saleable.
- Existing -1 pc write-off remains supported.

## Known limitations / manual verification
- One positive request creates one new item (+1 pc); multi-piece requests need individual item identities and are not treated as anonymous quantity.
- Browser-localStorage remains local to one browser and does not provide server-side locking, cross-device synchronization or database-grade multi-user concurrency.
- Real-factory stock/location reconciliation, browser interaction and multi-user concurrency were not manually verified.
- Main post-merge CI and GitHub Pages deployment should be confirmed separately in Actions.
