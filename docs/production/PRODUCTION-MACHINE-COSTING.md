# Production Machine Hourly Costing

## Machine Master setup
Create separate Machine Master records for each physical cutting and polishing machine. Set Process stage to exactly `Block Cutting` or `Polishing`, keep the machine Active, and enter measured power consumption (units/hour), electricity tariff (₹/unit), depreciation allocation (₹/hour), maintenance allocation (₹/hour), and consumables (₹/hour). Use actual factory records; seeded values are demonstration placeholders and must be replaced.

## Worker production entry
The Production Task selects one active machine from each stage and captures actual running hours independently. Values are retained with the local production job record. Zero hours produce zero cost. Invalid, negative, NaN or infinite inputs are rejected by the calculation helper; the Worker UI guards invalid hour values without throwing during render.

## Calculation
For each stage:
- Machine-only cost = running hours × (depreciation/hour + maintenance/hour + consumables/hour)
- Electricity units = running hours × power units/hour
- Electricity cost = electricity units × tariff/unit
- Stage total = machine-only cost + electricity cost

Cutting and polishing are calculated independently. Labour remains a separate production cost. The Worker job-cost total replaces legacy area-based cutting, polishing and consumable estimates with actual machine-only costs and adds electricity once. It retains block cost, labour and waste cost. Do not post the same electricity again through an expense voucher.

## Persistence and limitations
This is a frontend/local-browser workflow. Machine Master and Worker values use the existing browser-local persistence model; they are not multi-user or server-synchronised. Dashboard approval now posts a balanced production completion journal from the saved cost snapshot. The journal transfers raw block cost out of raw-block inventory and credits Production Cost Clearing for machine, electricity, labour and wastage processing cost; see `docs/accounting/PRODUCTION-COST-RECONCILIATION.md`. Real-factory end-to-end verification, multi-device concurrency and server synchronisation remain open. No backend files or APIs are changed by this work.


## Machine availability safeguard
When a valid Machine Master list exists in browser storage, Worker uses only Active machines for the selected stage. If all configured machines for a stage are Inactive or under Maintenance, the selector remains empty rather than silently substituting seeded demo machines. Seed records are used only when no valid stored machine list exists. Activate or add a real machine in Machine Master before recording production against that stage.

Production start and completion are blocked unless at least one Active machine exists for both Cutting and Polishing. The Worker screen displays a setup warning and disables the relevant controls when either stage has no selectable machine; this prevents zero-cost production from being recorded through an empty machine selection.


## Approval-gated finished inventory

Production Task now keeps newly recorded slabs in the saved production job only. It does not publish them to Slab Inventory while the job is in progress or awaiting approval. When an authorised approver accepts a Production completion, the frontend first posts (or confirms the idempotent existing) balanced completion journal and then upserts that job's slabs into Slab Inventory. A failed inventory write leaves the approval pending so the approver can retry; already-dispatched slab rows are not overwritten, and rows belonging to other production jobs are not deleted.

Rejecting a Production completion reopens that saved job for correction while preserving recorded slabs and returning the source block to Reserved status. The worker can correct the job and submit a new completion approval. This remains browser-local behaviour; concurrent devices and server synchronisation are not implemented.


## Finished-slab valuation reconciliation

At approval, the full approved production cost snapshot is allocated across the job's saleable slab area. Each slab's stored inventory cost is calculated proportionally, with any rounding remainder assigned to the final slab so the sum of slab costs equals the production completion journal debit exactly. Approval is blocked if the saved slab area does not reconcile to the approved area. Reports use each Available slab's stored cost when present, falling back to the configured/default area rate only for legacy rows without a valid stored cost.


## Saleable stock status after approval

Approved production inventory does not automatically mean every slab is saleable. A slab remains Pending Polishing until polishing is complete, then QC Pending until its QC result is Approved/Passed. Rejected slabs are marked Rejected and rework slabs are held as QC Hold. Only slabs with completed polishing and a passing/approved QC result enter Available stock.


## Approval storage reliability

Worker now verifies that a Production completion approval was actually persisted before locking the job or marking the source block Completed. Dashboard approval/rejection also verifies that the status update was saved; a storage failure is surfaced as an actionable message instead of silently presenting a successful action. A posted journal remains idempotent, so a pending approval can be retried safely if the status write fails.
