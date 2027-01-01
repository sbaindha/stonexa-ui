# Stonexa ERP — Current Project State

**Source reviewed:** GitHub `main`, commit `933f8af5b13860338fed4c0c53e85cf52bba666b`  
**Package version:** `0.70.0`  
**Scope:** Frontend repository review; not a production-readiness certification.

## Application foundation
- Frontend: React 18, TypeScript and Vite.
- Tests: Vitest. Scripts for typecheck, lint and production build are defined in `package.json`.
- Application source: `src/`; project documentation: `docs/`.
- Reviewed transaction/accounting workflows persist records in browser localStorage. They do not provide server-side transaction guarantees or cross-device synchronization.

## Implemented frontend capabilities evidenced by source and merged changes
### Factory and business
- Factory, production, inventory, purchase and business workspaces are present.
- General Purchase has accounting/inventory integration, payment/advance lifecycle and reversal handling.
- Block Purchase has calculation and supplier/transporter bill workflows documented in historical step records.
- Sales invoice posting separates taxable revenue and output GST; receipts use the gross invoice amount and capture payment metadata.
- Supported sales dispatch posts stock-out and COGS and validates stock/cost prerequisites.
- Sales invoice cancellation creates credit-note and related accounting/GST/receipt reversals.
- Payroll posting separates gross salary expense, deductions payable and net cash; payroll reversal reverses all three components.
- Payroll voucher identity includes pay period; payroll voucher and reversal amounts preserve paise precision.
- Unsafe edits/deletes of posted invoices, paid payroll records and dispatched sales records are guarded where no supported reversal workflow exists.
- Stock transfers validate the source location and update block/slab location, approval status and movement history in one rollback-protected local transaction.
- Stock adjustments support one-piece negative write-off of an existing block/slab and one-piece positive creation of a new Block or Slab.
- New Blocks are created as `Pending Inspection`; new Slabs are created as `QC Pending`, so approval does not make unverified stock saleable.
- Positive adjustment requires unique item ID, granite, dimensions, location and cost; Block also requires weight, while Slab requires thickness and finish.
- Positive and negative stock adjustments post balanced Inventory / Stock Adjustment Gain or Inventory Write-off Expense journal entries atomically with stock and movement updates; write-off requires recorded item cost.
- Stock Movements is a read-only view of the central posted movement log. Block Purchase inward commits Purchase, Block Yard and per-block IN movements atomically; new Sales Dispatch commits one OUT movement per selected slab.
- Block Yard and Slab Inventory rows with posted movement history are protected from generic edit/delete without a reversal workflow.
- ProductionTask no longer deletes unrelated slab/remnant records during state synchronization; it preserves dispatched/QC/cost facts, keeps new slabs QC Pending and requires an Available source Block to start cutting.
- Production completion creates a pending supervisor approval; approval atomically consumes the reserved source Block, posts per-slab and per-remnant IN movements, creates QC Pending slab inventory and usable remnant inventory, and updates approval/job state.
- Production cost is allocated by physical volume: slab and remnant volume use length × width × actual thickness (mm) / 304.8; waste volume uses recorded kg divided by verified granite-specific density from Granite Master. Block and processing costs are apportioned across slabs, usable remnants and waste; waste allocation plus the per-kg waste charge is posted to Production Loss Expense.
- Worker requires explicit actual amounts for cutting/machine, labour, polishing, consumables, electricity, other overhead and waste processing/disposal before production completion can be submitted. Estimate values are placeholders only; 0 must be explicitly entered where a head does not apply. Machine Master now has separate power, electricity tariff, depreciation, maintenance and consumables rates; Worker captures cutting and polishing machine hours separately and calculates stage-specific machine costs, electricity and power units into the approval snapshot, retaining machine IDs and usage evidence. A tested reconciliation service can reclassify posted source expense debits against Production Cost Clearing without double-posting expense; the voucher-selection UI and end-to-end workflow remain open.
- The production journal debits Finished Slabs Inventory, Usable Remnants Inventory and Production Loss Expense; credits Raw Blocks Inventory and Production Cost Clearing. Source block book cost must match the production snapshot; remnant thickness is mandatory.
- Rejected completion releases the reserved Block and reopens the job without posting movements or journal entries.
- Pending/approved stock request rows are protected from edits/deletes; rejected requests update their register status.

## Accounting and integrity
- Separate Accounting navigation entries exist for Accounting, Journal, Ledger, Party Ledgers, Chart of Accounts, Financial Statements and Reconciliation.
- Central journal and inventory movement records are browser-local and append-oriented.
- Journal validation checks minimum line count, non-negative amounts, no simultaneous debit/credit on a line and equal debit/credit totals.
- Reversal entries retain references and swap debit/credit sides. A second reversal of the same original journal entry is rejected.
- Document numbers are validated against expected series and record year; historical years and legacy duplicate numbers have repair handling.
- Selected purchase, sales, payroll, expense/voucher and dispatch workflows are integrated; universal coverage of every module action is not established.

### Print/PDF and export
- Print/PDF support exists for Accounting pages, Voucher Register, General Purchase Register, Supplier/Transporter Ledger, generic module registers, Audit Log and Master Data.
- Generic module and Master Data print views include the full filtered/sorted dataset, not only the current pagination slice.
- CSV export exists in selected registers and workspaces.
- Browser print-preview visual accuracy, long multi-page rendering and cross-browser output still require manual verification.

## Not completed / limitations
1. Browser-local data does not synchronize automatically across devices, browsers, users or factories.
2. localStorage does not provide database-grade atomicity, server-side locking or reliable multi-user conflict resolution.
3. Do not describe FastAPI/PostgreSQL backend integration as complete based on this frontend repository state.
4. Frontend role checks are not server-side authorization and can be bypassed by a modified client.
5. Central journal presence does not prove every module action posts correctly; create/edit/settle/cancel/return/reversal paths need workflow-specific tests.
6. Financial summaries are management views, not certified statutory financial statements.
7. Bank matching suggestions are advisory and do not prove settlement.
8. Full per-slab reconciliation across reservation, production consumption, remnants, transfers and dispatch remains a verification requirement.
9. Browser backup is not centralized, scheduled or tamper-proof server backup.
10. Print/PDF automated build success does not prove visual correctness in real browser print preview.
11. CI does not prove real-browser, mobile responsive or physical-device behavior.

## Verification status
- PR #70 merged production approval and volume-based cost allocation as `f7a9087e005ffaf973c66cfe4cde14f5d515a3de`.
- PR #70 CI, Source ZIP and PR deployment passed; 315 tests across 19 files, TypeScript typecheck, ESLint and production build passed. Main CI and Pages deployment also succeeded.
- PR #72 added granite-specific verified density to Granite Master; production submission now blocks if density is blank or invalid. PR CI, Source ZIP and PR deployment passed; main CI and Pages deployment succeeded.
- PR #74 added required actual production cost inputs (seven cost heads), persisted them with the job and included electricity/other overhead in the production cost pool. PR CI, Source ZIP and PR deployment passed; main CI and Pages deployment are running for the merge commit.
- Historical reports retain their original test scope and limitations; see [testing](./testing/).

## Update policy
Update this file when architecture, persistence, module integration, security controls or release status materially changes. Add merged work to [change history](./releases/CHANGE-HISTORY-PR-26-49.md) and keep [production costing rules](./production/PRODUCTION-COSTING-RULES.md) current.
