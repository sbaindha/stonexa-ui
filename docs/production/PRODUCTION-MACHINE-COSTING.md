# Production Machine Hourly Costing

## Separate machine records and process stages

Cutting and polishing are different production stages and must use their own machine-master records and actual running hours. Do not infer polishing cost from cutting output area or reuse the cutting machine rate.

## Hourly cost components

Configure each machine from factory records:
- Power consumption (units/kWh per running hour)
- Electricity tariff (₹ per unit)
- Depreciation (₹ per running hour)
- Maintenance allocation (₹ per running hour)
- Consumables (₹ per running hour)

For each stage:
- Machine-only cost = running hours × (depreciation/hour + maintenance/hour + consumables/hour)
- Electricity units = running hours × power units/hour
- Electricity cost = electricity units × tariff/unit
- Stage total = machine-only cost + electricity cost

Labour is recorded separately. Do not include labour or electricity in the machine-only subtotal, and do not add electricity a second time if it has already been included in an expense voucher.

## Implementation status

The pure calculation helper in src/productionMachineCost.ts provides validated calculations for cutting and polishing independently. Inputs must be finite, non-negative numbers. Monetary and unit totals are rounded to two decimal places.

This is the calculation foundation. Worker-facing machine selection, hour capture, machine-master component fields and end-to-end production allocation still need to be connected before this is a complete operational costing workflow. Demo machine rates must not be presented as actual factory costs.