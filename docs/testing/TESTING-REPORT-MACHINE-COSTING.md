# Stonexa ERP — Machine Costing Test Report

**Scope:** Separate cutting and polishing machine cost calculation and Machine Master rate fields.

## Implemented
- Machine Master now captures power units/hour, electricity tariff/unit, depreciation/hour, maintenance/hour and consumables/hour.
- Legacy seeded cost/hour remains reference-only and is not used by the calculator.
- Pure calculator returns separate cutting and polishing machine cost, power units and electricity.
- Labour is deliberately excluded from machine-only cost to prevent double counting.
- Invalid negative/non-finite rates and swapped machine stages are rejected.

## Automated test coverage
- Stage-level hourly calculation.
- Separate cutting and polishing totals.
- Combined electricity and power-unit totals.
- Stage mismatch validation.
- Negative and invalid input validation.

## Remaining work
- Machine running-hour inputs are now present in the Worker production workflow and persist with the local production job.
- When both stage hours are entered, machine-only cutting/polishing cost and electricity/power units are calculated from configured Machine Master rates and included in the approval cost snapshot.
- Link machine, electricity, consumable and labour costs to source expense/payment vouchers and reconcile Production Cost Clearing.
- Automated approval-payload test verifies machine IDs, running hours and stage-wise power units are retained.\n- Run browser-level Worker → Supervisor approval → ledger walkthrough; this has not yet been manually performed.
- Configure zero-default rates from verified factory records; demo values must not be treated as actual.
