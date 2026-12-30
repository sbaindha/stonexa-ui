# Stonexa v0.60.0 — Supplier & Transporter Ledger Register

## Scope
- Adds a dedicated Ledger Register sourced from the existing browser-local purchase draft store (`stonexa-block-purchase-drafts-v1`).
- Includes only inwarded purchases with a saved supplier bill.
- Produces separate Supplier and Transporter bill entries and separate payment entries.
- Supports creditor-type, date-range and free-text filters, summary totals, running balances, refresh and CSV export.
- Freight is assigned to Supplier when `freightMode` is `purchase_bill`, and to Transporter when `freightMode` is `transporter_bill`, preventing the same freight from being listed under both creditors.

## Calculation rules
- Supplier credit = taxable amount + GST + loading + royalty + other expense + freight only when freight is part of the purchase bill.
- Transporter credit = freight only when freight mode is `transporter_bill`.
- Payment rows are debits against the corresponding creditor.
- Running balances are calculated per creditor type and party in date order.

## Limitations
- This is a browser-local derived register, not a general ledger or accounting posting engine.
- Opening balances, manual journal entries, credit notes, debit notes, payment reversals and cross-device synchronization are not included.
- Transporter identity currently uses the transporter bill number when present; a dedicated transporter master/party ID is a future requirement.
