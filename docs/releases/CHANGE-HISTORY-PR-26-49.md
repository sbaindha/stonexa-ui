# Stonexa ERP — Change History PR #26–#49

Concise index of material merged work. This is not a substitute for reviewing the PR diff or current source.

| PR | Area | Delivered change |
|---:|---|---|
| #26 | Accounting | Accounting workspace foundations: voucher register, account-wise ledger and selected purchase, sales, payroll and inventory integrations |
| #27 | Navigation/UI | Split Accounting into dedicated pages instead of one tab-only page |
| #28 | Purchase UX | Simplified General Purchase form |
| #29 | Supplier advances | Improved advance reversal safety |
| #30 | Block Purchase | Linked journal reversal handling |
| #31 | Purchase reconciliation | Improved purchase/transporter voucher reconciliation |
| #32 | Sales | Integrated Sales Invoice and Receipt posting |
| #33 | Dispatch | Added dispatch stock-out and COGS accounting with validation |
| #34 | Payroll | Made payroll voucher identity period-specific |
| #35 | Sales GST | Separated taxable sales revenue and output GST payable |
| #36 | Data integrity | Protected posted invoices, paid payroll and dispatched sales from unsafe edits/deletes |
| #37–#44 | Other fixes | Refer to individual PRs and repository history; no unverified consolidated claim is made here |
| #45 | Sales GST | Fixed GST aggregation when a pending invoice is first issued, avoiding missed/duplicate aggregation |
| #46 | Payroll precision | Preserved paise in payroll voucher/reversal amounts and tightened journal mapping tolerance |
| #47 | Expense reversal | Preserved paise in expense reversal vouchers |
| #48 | Numbering | Validated document numbers against expected series and record year |
| #49 | Journal reversal | Prevented multiple reversals of the same original journal entry, including batch posting paths |

## Verification notes
- PR #49 merged as `aa07fc7789408f83efb40f2d7d43cf2cebf7b7b9`.
- PR #49 branch CI, Source ZIP and PR deployment workflows completed successfully before merge.
- Main push CI and GitHub Pages deployment were queued when this record was written; check Actions for final post-merge results.
- PR CI success is not the same as main post-merge deployment success.
- This document does not assert manual browser verification.
