# Stonexa ERP — Machine Costing and Source Voucher Reconciliation Test Report

**Scope:** Separate cutting and polishing machine costing, persisted machine usage evidence, and accounting reclassification of already-posted source expense vouchers.

## Implemented
- Machine Master captures power units/hour, electricity tariff/unit, depreciation/hour, maintenance/hour and consumables/hour.
- Worker captures cutting and polishing machine hours separately; machine IDs, hours and power units persist in the production approval snapshot.
- Labour is deliberately excluded from machine-only cost to prevent double counting.
- The reconciliation service reclassifies source expense debits to Production Cost Clearing by debiting clearing and crediting the exact expense account.
- Reconciliation validates the approved production journal, accounting source voucher, source account balance, clearing-credit ceiling and duplicate job reconciliation.

## Automated test coverage
- Stage-level hourly calculation, separate cutting/polishing totals, electricity and power units.
- Machine stage mismatch and invalid rate validation.
- Machine IDs, running hours and stage-wise power units in the approval payload.
- Source voucher expense reclassification without modifying the original voucher.
- Rejecting an allocation above the source expense debit.
- Rejecting a reconciliation above Production Cost Clearing credit.
- Rejecting duplicate reconciliation for the same production job.

## Remaining work
- Connect a worker/supervisor-facing voucher selection and reconciliation screen to the service.
- Support safe partial reconciliation and prevent one source voucher/account balance from being allocated across multiple jobs beyond its remaining debit.
- Run browser-level Worker → Supervisor approval → voucher reconciliation → ledger walkthrough; this has not yet been manually performed.
- Configure zero-default machine rates from verified factory records; demo values must not be treated as actual.
