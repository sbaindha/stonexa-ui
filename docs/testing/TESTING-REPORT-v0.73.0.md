# Stonexa ERP — Testing Report v0.73.0

**Scope:** Canonical item-level inventory movement ledger and atomic stock source workflows (PR #66).  
**Merge commit:** `17fd3e44eb5e5ccc1e1116a225c9f8d82f34904f`.

## Automated verification
- PR CI: [53082548686](https://github.com/sbaindha/stonexa-ui/actions/runs/53082548686) — success.
- Source ZIP: [53082548652](https://github.com/sbaindha/stonexa-ui/actions/runs/53082548652) — success.
- PR deployment workflow: [53082548660](https://github.com/sbaindha/stonexa-ui/actions/runs/53082548660) — success.
- TypeScript typecheck — passed.
- Vitest — 18 test files, 308 tests passed.
- ESLint — passed.
- Vite production build — passed.

## Regression coverage
- Atomic batch posting for multiple Block Purchase inward movements.
- Per-slab OUT movement posting with one balanced COGS journal for Sales Dispatch.
- Central movement ledger register is read-only and derives rows from posted movements.
- Inventory records with posted movements are protected from generic edits/deletes.
- Existing inventory movement and journal rollback tests remain passing.

## Known limitations / manual verification
- Historical aggregate Sales Dispatch movements cannot be reconstructed into per-slab records because the original selected slab IDs were not saved.
- Production consumption, remnant creation, QC transitions and some legacy purchase/return paths still need end-to-end source-to-movement reconciliation.
- Browser-localStorage does not provide server-side locking or cross-device synchronization.
- Real-factory stock reconciliation and browser-level interaction were not manually verified.
- Main post-merge CI and GitHub Pages deployment should be confirmed separately in Actions.
