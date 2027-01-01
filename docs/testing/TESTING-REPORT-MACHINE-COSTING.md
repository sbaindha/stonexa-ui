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
- Connect machine selection and actual running-hour entry to the Worker production workflow.
- Persist job-level machine-hour and power-unit evidence in the approval snapshot.
- Link machine, electricity, consumable and labour costs to source expense/payment vouchers and reconcile Production Cost Clearing.
- Run browser-level Worker → Supervisor approval → ledger walkthrough after integration.
- Configure zero-default rates from verified factory records; demo values must not be treated as actual.
