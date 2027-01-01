# Stonexa ERP — Testing Report v0.76.0

**Scope:** Granite-specific production density (PR #72).  
**Merge commit:** `782dd8ce788ba6aefc7503f949a8792fc48f9e48`.

## Automated verification
- PR CI: [53102189884](https://github.com/sbaindha/stonexa-ui/actions/runs/53102189884) — success.
- Source ZIP: [53102189921](https://github.com/sbaindha/stonexa-ui/actions/runs/53102189921) — success.
- PR deployment workflow: [53102189811](https://github.com/sbaindha/stonexa-ui/actions/runs/53102189811) — success.
- TypeScript typecheck — passed.
- Vitest — passed.
- ESLint — passed.
- Vite production build — passed.
- Main CI and GitHub Pages deployment after merge — success.

## Regression coverage
- Granite density lookup is case-insensitive and matches the selected granite name.
- Missing, non-positive or unknown granite density is rejected.
- Waste volume changes with the configured density.
- Production allocation uses the same granite density for waste volume and slab/remnant weight.

## Manual verification / limitations
- Existing Granite Master rows have blank density; factory owner must enter a verified value for each granite variety before production approval.
- Confirm density against quarry/lab data; do not copy a generic default across varieties.
- Worker cutting, machine runtime, electricity, consumables and labour are still cost estimates, not measured actual costs.
- Production Cost Clearing reconciliation to actual source transactions remains open.
- Browser-level production and accounting walkthrough has not been manually performed.
