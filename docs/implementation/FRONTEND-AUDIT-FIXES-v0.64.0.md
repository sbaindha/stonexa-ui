# STONEXA ERP — Frontend Audit Fixes v0.64.0

## Scope

Frontend-only changes. No FastAPI, PostgreSQL, schema, or backend implementation was started or modified.

## Fixed / improved

1. **Ledger posting direction**
   - Customer receipts credit debtor accounts and reduce receivables.
   - Supplier/transporter payments debit creditor accounts and reduce payables.
   - Supplier/transporter bills credit creditor accounts and increase payables.
   - Expenses debit expense accounts.
   - Reversal vouchers invert the original posting direction.
   - New ledger rows retain voucher references and signed running-balance metadata.
   - Amounts posted through the Block Purchase accounting helper retain paise (two decimal places).

2. **Purchase accounting integrity**
   - New payments create voucher-linked ledger postings.
   - Payment edits append a reversal and a replacement voucher rather than silently leaving the old amount in accounting.
   - Payment deletion requires a successful reversal before the purchase payment record is removed.
   - Supplier bill revisions reverse previous supplier and transporter liabilities and post the revised bill.
   - Accounting + ledger posting uses a best-effort localStorage rollback if the second write fails.

3. **Purchase → Block Yard → Production**
   - Confirmed inward creates one Block Yard record per permanent block ID.
   - Duplicate permanent IDs already present in Block Yard stop inward.
   - Inward writes Block Yard and purchase draft data with best-effort rollback.
   - Saving a supplier bill updates per-block landed cost using TON-proportional freight, loading, royalty and other expenses; GST remains excluded from inventory cost.
   - Production cost lookup can read landed cost from the new Block Purchase draft store.

4. **Local data integrity**
   - Added `readStoredRowsOrSeed` so an intentionally empty saved table remains empty after reload instead of restoring demo rows.
   - Malformed stored row data is copied to a `.corrupt-backup` key before it is treated as empty.
   - Module workspaces display a warning when localStorage writes fail.

5. **Permissions and destructive actions**
   - Module save, edit, add and delete handlers recheck role permissions at action time.
   - Master-data save/edit/delete handlers recheck role permissions.
   - Hard delete is disabled for transaction modules with downstream effects; purchase drafts retain their dedicated Draft-only delete workflow.
   - Worker view access remains available for polishing and edge cutting; worker delete access is denied.

6. **Reconciliation and validation**
   - Invalid freight modes and GST rates are flagged instead of silently being capped/treated as supplier freight.
   - Duplicate transporter bill checks use transporter identity + bill number.
   - Separate freight requires transporter name and transporter bill number when the computed freight is positive.

7. **Backup and restore**
   - Added Settings → Local Data Backup & Restore.
   - JSON backup includes `stonexa-*` data except the login session.
   - Restore validates the backup envelope and each stored JSON value, confirms replacement, and attempts rollback if storage fails.

## Known limitations retained by design

- Browser localStorage is still the only persistence layer; data is not shared across devices/users.
- Client-side role previews are not a security boundary.
- localStorage cannot provide database-grade multi-key atomic transactions; rollback is best-effort.
- Some demo dashboards and module metrics remain illustrative rather than live operational reporting.
- No backend APIs, server authentication, server-side RBAC, or PostgreSQL work was performed.
