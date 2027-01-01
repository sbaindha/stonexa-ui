# Stonexa ERP — Testing Report v0.77.0

**Scope:** Actual production cost capture and journal clearing allocation (PR #74).  
**Merge commit:** `67e93e34cf4297e6dff02c371b7bac369084a183`.

## Automated verification
- PR CI: [53102609613](https://github.com/sbaindha/stonexa-ui/actions/runs/53102609613) — success.
- Source ZIP: [53102609651](https://github.com/sbaindha/stonexa-ui/actions/runs/53102609651) — success.
- PR deployment workflow: [53102609650](https://github.com/sbaindha/stonexa-ui/actions/runs/53102609650) — success.
- TypeScript typecheck — passed.
- Vitest — passed.
- ESLint — passed.
- Vite production build — passed.
- Main post-merge CI and GitHub Pages deployment — running when this report was prepared.

## Regression coverage
- Actual production cost inputs include cutting/machine, labour, polishing, consumables, electricity, other overhead and waste processing/disposal.
- Missing/blank cost head is rejected; zero must be explicitly entered for a non-applicable head.
- Actual cost inputs persist with the production job and flow into approval snapshot.
- Electricity and other overhead are included in production cost allocation and Production Cost Clearing exactly once.
- Journal debit/credit totals remain balanced.

## Manual verification / limitations
- Machine hours and electricity/power units are not yet captured as measured quantities.
- Actual entered amounts must be supported by factory records and linked to source expense/payment vouchers; source-voucher reconciliation remains open.
- Production Cost Clearing balance should be reconciled against source expenses before financial reporting.
- Browser-level Worker → approval → accounting ledger walkthrough has not been manually performed.
