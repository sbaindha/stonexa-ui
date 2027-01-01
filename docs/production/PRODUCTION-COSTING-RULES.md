# Production Costing and Completion Approval

## Workflow
1. Worker records the output Slabs, usable Remnants, actual thickness and Waste.
2. Worker submits the completed job for Supervisor approval. Submitting does not post inventory or accounting.
3. Supervisor approval validates the source Block is still Reserved and its recorded Block Yard book cost agrees with the job cost snapshot.
4. Approval consumes the source Block, posts one OUT movement for the Block, one IN movement per Slab and Remnant, creates the inventory records, posts the production journal and updates the approval/job state in one rollback-protected local transaction.
5. Produced Slabs remain **QC Pending** and are not saleable until QC approval. Usable Remnants are returned to Block Yard as Available stock.
6. Rejection releases the reserved Block and reopens the job for correction; no stock movement or journal is posted.

## Volume calculation
- Slab volume (cft) = Length (ft) × Width (ft) × Actual Thickness (mm) ÷ 304.8.
- Remnant volume (cft) = Length (ft) × Width (ft) × Actual Thickness (mm) ÷ 304.8.
- Waste volume (cft) = Waste weight (kg) ÷ verified density (kg/cft) maintained per granite variety in Granite Master.
- Slab and remnant weight (kg) = volume (cft) × the same selected granite density.
- Production submission is blocked when the selected granite has no positive density configured; no generic density is silently assumed for costing.

## Cost allocation
- Cost pool = source Block cost + actual cutting/machine + actual labour + actual polishing + consumables + electricity + other overheads.
- Allocate the cost pool proportionally across Slab, usable Remnant and Waste physical volumes.
- The Slab and Remnant shares become their stored inventory costs. Slab rate per sq.ft is allocated Slab cost divided by physical area.
- Waste share plus the existing per-kg waste charge is posted to Production Loss Expense.
- All amounts are rounded to paise; the final output allocation absorbs rounding residue so allocated amounts reconcile to the cost pool.

## Separate cutting and polishing machine costing

- Cutting and polishing are separate machine stages. Each machine is maintained as its own Machine Master record; a cutting machine cannot be selected as the polishing machine.
- Machine Master captures measured power consumption (units/hour), electricity tariff (₹/unit), hourly depreciation, hourly maintenance and hourly consumables (blade/abrasive) rates.
- For each stage, record actual running hours. Power units = running hours × units/hour; electricity = power units × tariff.
- Machine-only cost = running hours × (depreciation/hour + maintenance/hour + consumables/hour). Labour is excluded and remains a separate actual cost head.
- Cutting and polishing machine costs are calculated separately and then added to their respective production cost heads. Electricity remains separately identifiable to avoid including it twice in machine-only cost.
- Legacy seeded cost/hour values are reference/demo values only; they are not used by the actual machine-cost calculator. New master rates default to zero and must be configured from factory records before use.
- Until actual running hours and measured rates are captured for a machine/job, do not present a calculated machine cost as actual. Use a clearly labelled estimate and reconcile it to source expense/payment vouchers.

## Accounting entry
- Debit Inventory - Finished Slabs for the allocated Slab costs excluding rejected Slabs.
- Debit Inventory - Usable Remnants for allocated Remnant costs.
- Debit Production Loss Expense for Waste allocation, waste processing charge and rejected Slab cost.
- Credit Inventory - Raw Blocks for source Block book cost.
- Credit Production Cost Clearing for actual cutting/machine, labour, polishing, consumables, electricity, other overheads and waste processing/disposal charges.

The Production Cost Clearing credit represents the production cost absorption amount. Actual Worker-entered cost amounts are required before submission. Demo per-area rates are displayed as placeholders only and are not posted as actual costs. Machine Master rate fields and Worker job-level cutting/polishing hour capture are available. When both stage hours are entered, machine-only costs, electricity and power units are calculated from configured rates and included in the production approval snapshot together with machine IDs, running hours and stage-wise power units. Source-voucher reconciliation remains pending. Entered amounts must be supported by factory records and reconciled to the source ledgers. Current Worker cost estimates still use configured demo per-area rates; they must be replaced/reconciled with measured machine hours, electricity, consumables and actual labour before production financials are treated as actual costs.

## Controls and limitations
- A source Block must exist, be Reserved and have a positive recorded cost. If its stored book cost differs from the job snapshot, approval is blocked pending reconciliation.
- Remnant thickness is mandatory; dimensions must contain positive length and width in feet.
- Duplicate output IDs and duplicate production movements are rejected.
- New Slabs remain QC Pending; rejected Slabs are classified to Production Loss.
- This is a browser-local transaction with rollback-on-error, not a server/database transaction. Cross-device concurrency, multi-user locking and server-side authorization require backend integration.
