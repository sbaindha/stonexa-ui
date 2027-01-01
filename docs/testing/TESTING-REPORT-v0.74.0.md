# Stonexa ERP — Testing Report v0.74.0

**Scope:** Production inventory synchronization safety and QC gating (PR #68).  
**Merge commit:** `933f8af5b13860338fed4c0c53e85cf52bba666b`.

## Automated verification
- PR CI: [53082964636](https://github.com/sbaindha/stonexa-ui/actions/runs/53082964636) — success.
- Source ZIP: [53082964611](https://github.com/sbaindha/stonexa-ui/actions/runs/53082964611) — success.
- PR deployment workflow: [53082964647](https://github.com/sbaindha/stonexa-ui/actions/runs/53082964647) — success.
- TypeScript typecheck — passed.
- Vitest — 18 test files, 310 tests passed.
- ESLint — passed.
- Vite production build — passed.

## Regression coverage
- Existing slab and remnant rows are not deleted by a stale/partial production job snapshot.
- Dispatched slab status is preserved.
- QC status and recorded slab cost are preserved during production sync.
- New production slabs remain QC Pending until approved; rejected slabs remain Rejected.
- Production cannot start unless the selected source Block exists with Available status.

## Known limitations / manual verification
- Production completion approval is not yet atomically linked to source Block consumption and per-slab/remnant output movements.
- Production cost allocation among slabs, usable remnants and waste requires a defined costing rule before journal posting.
- Browser-level worker/supervisor approval and real-factory reconciliation were not manually verified.
- Main post-merge CI and GitHub Pages deployment should be confirmed separately in Actions.
