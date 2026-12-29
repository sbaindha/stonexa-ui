# Block Purchase — Step 7: Supplier Payment & Ledger UI (v0.48.7)

## Implemented
- Payment entry is available only for inwarded purchases that have a saved supplier bill.
- Captures payment date, amount, mode (Cash, Bank Transfer, UPI, Cheque, Other), transaction/UTR/cheque reference and notes.
- Displays bill-plus-separately-entered-expenses total, payments recorded to date and outstanding balance.
- Supports multiple partial payments; full payment is represented when outstanding reaches zero.
- Prevents zero/negative payments and prevents a payment from exceeding the currently calculated outstanding balance.
- Adds Paid and Outstanding columns to the purchase register and a payment history table per purchase.
- Legacy records without a `payments` array are loaded as having no payments.

## Calculation
`Payable for demo = Taxable bill value + GST + separately recorded freight/loading/royalty/other expenses`

`Outstanding = max(0, Payable for demo − sum of recorded payments)`

## Controls / limitations
- Payment entries are browser-local demo records only. No bank API verification, cashbook, supplier ledger posting, voucher numbering, accounting journal, reconciliation, or multi-user concurrency is implemented.
- Payment amount is limited to outstanding balance. If bill or expense values are edited later, the displayed outstanding is recalculated from the updated bill and stored payments; historical accounting adjustments are not generated.
- No payment edit/delete workflow is included in this UI step.
