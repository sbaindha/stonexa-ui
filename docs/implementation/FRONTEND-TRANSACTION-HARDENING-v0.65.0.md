# STONEXA ERP — Frontend Transaction Hardening v0.65.0

## Implemented

### Accounting
- Added a balanced double-entry journal model (`stonexa-accounting-journal-v1`). Every entry requires at least two account lines, non-negative amounts, no simultaneous debit and credit on one line, and equal debit/credit totals.
- Added mapping for supplier bills, supplier payments, customer receipts, sales invoices and expense/payroll vouchers.
- Added immutable reversal-entry generation by swapping debit and credit sides.
- Added source/type duplicate protection when posting journal entries.
- Existing legacy accounting/ledger rows remain for UI compatibility; the new journal is an additional structured record, not yet a complete chart-of-accounts/general-ledger replacement.

### Inventory
- Added append-only inventory movement records (`stonexa-inventory-movements-v1`) with source IDs, item IDs, quantities, units, reasons and reversal references.
- Added one-time movement reversal helper.
- QC outcomes and sales dispatch now record movement history alongside the affected slab-stock rows through a best-effort multi-key commit helper.
- Dispatch movement currently records aggregate slab stock quantity, not a fully allocated per-slab movement list.

### Cross-key persistence
- Added a local transaction log (`stonexa-transaction-log-v1`) and a multi-key localStorage commit helper with rollback attempts on write errors.
- This does not provide database-grade atomicity, multi-tab locking, or concurrent-user conflict resolution.

### Permissions
- Added regression tests for worker restrictions, supervisor financial edit restrictions, and hard-delete protections.
- Permissions remain frontend-only checks and can be bypassed by a modified client.

### Backup
- New exports use backup format v2 with an FNV-1a integrity checksum.
- Restore validates the checksum before replacing storage and continues to accept legacy v1 backups.
- The checksum is for accidental corruption detection, not cryptographic authenticity or tamper-proofing.

## Not completed / known limitations

- No backend or database work was done.
- No server authentication or server-side RBAC exists.
- Full inventory lifecycle reconciliation (per-slab reservations, production consumption, remnants, transfers, dispatch edits/reversals) remains pending.
- Full chart of accounts, trial balance, financial statements, tax postings, opening balances, and period close remain pending.
- Cross-module save flows are not yet universally routed through the transaction helper; legacy localStorage workflows remain in place.
- Multi-tab and concurrent-user safety remains limited by localStorage.
- Backup is still local-browser backup, not centralized or scheduled server backup.


## Bank statement local-storage failure handling (2027-01-01)

The Finance & Inventory workspace now catches browser-storage failures when adding bank statement lines or saving a suggested match. UI state is updated only after `localStorage.setItem` succeeds. If storage is unavailable or full, the user receives an explicit error and the screen does not falsely report that the line or reconciliation was saved. This remains browser-local persistence; it does not provide cross-device synchronization or atomic multi-tab locking.
