# Block Purchase Step 12 — Separate Supplier & Transporter Payment Ledgers (v0.59.0)

## Implemented in the browser-local frontend
- Supplier payments remain in `payments`; separate transporter payments are stored in `transporterPayments` for backward-compatible draft records.
- Payment modal has a Pay To selector. Transporter is selectable only when the purchase has a separate transporter payable.
- Supplier and transporter paid totals and outstanding balances are calculated independently; one creditor's payment cannot reduce the other's outstanding.
- Each creditor has its own payment history with date, amount, mode, reference and notes.
- Overpayment is rejected against the selected creditor's outstanding balance.
- Transaction references are checked case-insensitively across both creditor histories within the purchase.
- Bill edits are blocked if the revised freight mode/amount would invalidate already recorded transporter payments.
- Activity log records whether supplier or transporter payment was recorded.
- Existing records without `transporterPayments` remain readable.

## Validation and limitations
- Payment entries remain browser-local and are not posted to a production accounting ledger.
- No bank/UPI/cheque verification, supplier master-level consolidated ledger, transporter identity master, payment edit/reversal workflow, or cross-device synchronization is provided.
- Duplicate references are prevented within a purchase, not globally across all purchases or bank accounts.
- The frontend still uses the existing purchase permission `purchase:add` for payment entry.
