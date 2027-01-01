# Stonexa ERP — Testing Report v0.71.0

**Scope:** Stock Transfer and Stock Adjustment approval workflows merged in PR #61.
**Merge commit:** `d2d56a1b85f4d7d213b478fa1ea559b334cd761e`.

## Automated verification
- PR CI run: [53080646153](https://github.com/sbaindha/stonexa-ui/actions/runs/53080646153) — passed.
- Source ZIP run: [53080646149](https://github.com/sbaindha/stonexa-ui/actions/runs/53080646149) — passed.
- PR deployment workflow: [53080646148](https://github.com/sbaindha/stonexa-ui/actions/runs/53080646148) — passed.
- TypeScript typecheck — passed.
- Vitest — 18 test files, 302 tests passed.
- ESLint — passed.
- Vite production build — passed.

## Added regression coverage
- Successful slab transfer updates the actual inventory location and writes a linked inventory movement.
- Transfer is blocked when the source location no longer matches the item's current location; approval remains pending and no movement is written.
- One-piece negative adjustment writes off an existing slab and records an OUT movement.
- Positive adjustment is rejected unless the complete new inventory item is created through the inventory workflow first.
- Stock approval, register, inventory and movement changes use a rollback-protected localStorage transaction.

## Known limitations / manual verification
- Persistence remains browser-localStorage; this does not provide cross-device synchronization, server-side locking or database-grade multi-user concurrency.
- Positive adjustments require a dedicated new-item capture flow for ID, granite/type, dimensions, thickness, location, unit and cost.
- Browser-level interaction, real factory location hierarchy, and multi-user concurrency were not manually verified in this automated run.
- Main post-merge CI and GitHub Pages deployment should be confirmed separately in Actions.
