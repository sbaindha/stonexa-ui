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
- QC outcomes update the inspection record and slab status together in one rollback-capable transaction. QC status changes do not create quantity IN/OUT/ADJUST entries because inspection changes saleability, not physical slab quantity.
- QC rejects unknown slab IDs and dispatched slabs; the "Pass" result is normalized to Available like "Passed".
- Sales dispatch validates that available slab area covers the requested quantity before changing stock. Insufficient stock leaves sales, dispatch and inventory records unchanged.
- Dispatch selects whole available slabs; if their combined area exceeds the requested quantity, the user must confirm the actual dispatched area. The OUT movement records that actual area.
- Sales row, dispatch row, slab inventory rows and one OUT movement per dispatched slab are committed together. Dispatched sales records are locked against generic edits to prevent untracked stock reversals.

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


## Sales order product matching (2027-01-01)
- Dispatch candidates are restricted to the granite named in Order Details and, when supplied, the specified thickness and finish.
- Ambiguous or unrecognized granite descriptions fail closed instead of selecting unrelated available slabs.
- Matching-stock availability is calculated only from the order's product criteria; unrelated granite, thickness, finish and reserved slabs are not dispatched.

## Sales dispatch validation and atomic posting (2027-01-01)
- A dispatch is rejected when saleable Available slab area is below the requested quantity; no available slabs are marked Dispatched in that case.
- Whole-slab dispatch records the actual combined slab area in the inventory OUT movement. If that area exceeds the request, the user must confirm before posting.
- Sales, Dispatch, Slab Inventory and Inventory Movement are persisted in one rollback-capable transaction. A pending dispatch already registered for the same customer also blocks a duplicate dispatch.
- Generic edits to an already-dispatched sale are blocked because changing it without a stock reversal would break inventory reconciliation.
- Regression tests cover sufficient stock, insufficient stock, whole-slab area and no-op behavior for invalid quantities.


## Polishing completion and QC handoff (2027-01-01)
- Polishing completion now updates the polishing record and all referenced slab-inventory rows in one rollback-capable transaction.
- Completed slabs move to QC Pending instead of remaining in Pending Polishing or becoming immediately saleable.
- Batch references update every explicit SLB ID. Dispatched, Sold and Rejected slabs are protected from polishing completion.
- Completed polishing records are locked against generic edits so a stock-state reversal cannot occur without a controlled process.

## QC stock-status consistency (2027-01-01)
- A QC inspection and its slab-inventory status update are committed together; storage failure leaves both unchanged.
- QC status transitions no longer write a fake ADJUST +1 slab movement, preventing inspection/reinspection from inflating physical stock quantity.
- Unknown slab IDs and already-dispatched slabs are rejected by the QC workflow. "Pass", "Passed" and "Approved" all set the slab to Available; "Rework" sets QC Hold; "Rejected" sets Rejected.
- QC rejection approval creation is checked and a warning is shown if the approval record cannot be saved.

- Each per-slab OUT movement carries that slab's actual square-foot area and the originating sales order ID, enabling dispatch traceability and safe duplicate detection.


## Accounting and payroll posting consistency (2027-01-01)
- Posted manual accounting vouchers now save the voucher row, derived ledger row and balanced journal in one rollback-capable transaction. Pending vouchers are saved without posting downstream entries.
- Posted vouchers and paid payroll rows are locked against generic edits; corrections require a controlled reversal rather than changing an already-posted source record.
- Payroll payment now commits the payroll row, salary voucher, ledger row and balanced journal together. Storage or journal validation failures leave all four records unchanged.
- Payroll duplicate protection is scoped to employee + amount + calendar month, allowing recurring monthly salary payments while preventing a second same-month payment with the same amount.
- Large payment approval creation is checked after posting and the user is warned if the approval record cannot be saved.


## Sales invoice GST and receipt posting (2027-01-01)
- Sales invoices now expose per-invoice GST Rate (%) and optional manual GST Amount (₹). Invoice Amount is labelled as taxable value; GST is calculated from the entered rate unless a manual amount is supplied.
- Legacy six-column invoices retain the prior 12% demo calculation until migrated; new invoices must provide a valid 0–100% rate before Issued/Paid posting.
- GSTR-1 aggregation adds each invoice's actual GST amount, supporting mixed rates in one period. Filed periods and duplicate period rows are not modified; invoice issue is blocked if the GST period cannot be safely updated.
- Customer receipt amount includes taxable value plus GST. Receipt vouchers are deduplicated by invoice ID, not by customer and amount, so two different invoices with the same amount remain valid.
- Invoice issue commits the invoice and GST rows together. Invoice payment commits invoice, GST, receipt voucher, ledger row and balanced journal together.
- Issued invoice details and Paid invoices are locked against generic edits; an Issued invoice may transition to Paid only without changing its customer, taxable amount, date or GST details.


## Protection of posted source records (2027-01-01)
- Sales records already dispatched, final QC inspections, completed polishing jobs, posted accounting vouchers, paid payroll rows and issued/paid invoices cannot be hard-deleted from their source module.
- These records require a controlled reversal, return, credit note or reinspection workflow so their downstream stock, GST, ledger and journal entries remain traceable.
- Final QC records cannot be reset to Pending or reassigned to a different slab. Reinspection must create a new QC record; permitted result corrections continue to update the same slab status atomically.


## Corrupt browser-storage protection (2027-01-01)
- Module startup validates stored row payloads before writing them back. If the current module key contains malformed JSON or non-string row cells, the existing read helper preserves a `.corrupt-backup` copy and the module pauses automatic writes.
- Add, edit and delete operations are blocked while storage recovery is pending, preventing a fallback empty/demo state from overwriting the only recoverable copy.
- Valid empty arrays remain valid saved states; only a missing key initializes from demo seed rows.
- Added shared payload validation and regression tests for valid arrays, malformed cells, objects and null values.


## Stock transfer approval and inventory movement (2027-01-01)
- New stock-transfer requests are created as Pending with a complete item/location snapshot; the transfer row and approval record are committed together.
- Approval validates the source row and exact current location for an existing slab or block, then updates the inventory location, transfer status, approval status and paired OUT/IN movements in one rollback-capable transaction.
- Rejection updates the transfer and approval status atomically without changing inventory or posting movements.
- Legacy transfer approvals without a snapshot fail closed. Pending/approved/rejected transfer records cannot be hard-deleted.
- Stock adjustments are restricted to one existing slab/block ID and exactly +1 pc or -1 pc per request. Approval of -1 pc changes an Available item to Adjusted Out; +1 pc restores only an item previously marked Adjusted Out. Both paths post a signed ADJUST movement and update the adjustment row, inventory row and approval atomically.
- Legacy stock-adjustment approvals without an item-level snapshot fail closed; unsupported quantities or items not present in inventory cannot be approved.


## Multi-tab module conflict protection (2027-01-01)
- Module pages now compare the current localStorage value with the last observed baseline before persisting local edits.
- A storage event or baseline mismatch from another browser tab pauses local writes and blocks add/edit/delete operations rather than overwriting the other tab's changes.
- The user can explicitly reload the latest saved module data; the UI warns that this discards unsaved changes in the current tab.
- Transactional flows that already committed the same data are recognized as local commits and do not create false conflicts.


## Inventory movement traceability safeguards (2027-01-01)

- Every new inventory movement requires a non-empty source ID, item ID, unit and reason, in addition to valid movement type and quantity rules.
- A reversal can only be created for a movement that is already present in the stored inventory ledger. Reversal details are derived from the persisted original entry, not caller-supplied mutable fields.
- Regression tests cover missing traceability fields and attempts to reverse unposted/fabricated movements.


## Manual journal confirmation (2027-01-01)
- Finance manual-journal posting now checks the atomic journal helper result before showing a success message. Duplicate or rejected journal posts surface an error and do not claim that the journal was posted.


## Block Purchase storage recovery and multi-tab safety (2027-01-01)
- Invalid purchase drafts or nested purchase subrecords are quarantined with the original raw payload preserved in `.corrupt-backup`; automatic writes are paused so accepted rows cannot overwrite the only recoverable source.
- Block Purchase tracks its last persisted localStorage baseline and listens for cross-tab changes. Conflicts pause draft, bill, payment, inward, document, return and phase-2 mutations.
- Users can explicitly reload the latest purchase data; this discards unsaved changes in the current tab and resumes writes only after the latest payload validates.
