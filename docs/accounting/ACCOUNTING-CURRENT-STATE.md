# Stonexa ERP — Accounting Current-State Guide

**Reviewed source:** `main` commit `aa07fc7789408f83efb40f2d7d43cf2cebf7b7b9`.

## Accounting pages
- Accounting — voucher-oriented accounting workspace.
- Journal — central journal entries.
- Ledger — account-wise general ledger view.
- Party Ledgers — supplier/transporter/customer ledger and related views.
- Chart of Accounts — account master and opening balances.
- Financial Statements — management summaries derived from configured accounts and posted journal lines.
- Reconciliation — bank/reconciliation workspace.
- Stock Movements — inventory movement history, also linked under Factory Operations.

## Central journal model
A structured journal record includes journal ID, optional document number, source ID/module/type, date, description, journal lines (account/debit/credit), optional reversal reference and creation timestamp.

Integrity rules:
1. At least two journal lines.
2. No negative debit or credit values.
3. A line cannot carry debit and credit simultaneously.
4. Total debit equals total credit.
5. The same original journal entry cannot be reversed twice, even using a different reversal voucher ID.
6. Reversal retains original reference and swaps debit/credit sides.

## Inventory movement model
Movement records include source ID, item ID, IN/OUT/ADJUST type, quantity, unit, reason, optional from/to locations and optional reversal reference. The log is append-oriented. It does not prove that every operational stock change is reconciled to per-slab allocations.

## Posting coverage evidenced in merged changes
| Workflow | Documented integration |
|---|---|
| General Purchase | Purchase posting, stock receipt/return, supplier bill journal and posting replacement/reversal |
| General Purchase payments | Supplier payment, advance and allocation lifecycle with voucher/journal integration |
| Block Purchase | Bill/payment/return posting and reversal linking |
| Sales invoices | Receivable, taxable sales revenue and output GST; receipt linked to gross invoice |
| Sales dispatch | Inventory OUT and COGS posting for supported dispatch flow |
| Payroll | Period-specific payment voucher and journal mapping; paise precision |
| Accounting vouchers/expenses | Journal posting and reversal voucher precision |
| Posted-record protection | Guards unsafe edits/deletes of posted invoices, paid payroll, dispatched sales and posted vouchers |

This table describes supported paths, not every status transition or every action. Verify active source and tests before claiming universal posting.

## GST treatment
- Sales invoice journal separates taxable sales revenue from output GST payable.
- Invoice receivable is gross including GST; receipts apply to gross invoice amount.
- General Purchase/block purchase input GST treatment is separate from inventory landed cost; check current purchase rules/source before changing it.
- GST register totals must be reconciled against journal postings; a register alone does not prove tax liability was posted.

## Document numbering and precision
- Existing document number is checked against expected series and record year. Malformed/wrong-series/wrong-year values are reassigned; sequence scan is year-scoped.
- Numbering remains browser-local and is not guaranteed unique across devices/concurrent users.
- Voucher and reversal amounts preserve paise to two decimal places where applicable. Journal mapping tolerance is paise-level, not whole-rupee rounding.

## Limitations
- localStorage is not a production ledger database or server-side subledger.
- No cross-device synchronization, multi-user isolation or database-grade atomicity.
- Financial summaries are management views, not certified statutory statements.
- Amount-based bank matching is advisory and does not prove settlement.
- Legacy rows may not have migrated into central journal or chart of accounts.
- Universal accounting is not complete until every workflow's create/edit/settle/cancel/return/refund/credit-note/debit-note/reversal path is audited and tested.
- Tax treatment and account mapping require finance-owner review before production use.

## Required regression scenarios
For each source module test create/post, partial/full settlement, duplicate retry, pre-post edit, post-post edit, cancellation/return/credit note, reversal/duplicate reversal, paise amounts, document series/year, and reconciliation among source record, journal, party balance, inventory and GST register.
