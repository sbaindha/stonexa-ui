# Block Purchase Step 11 — Purchase / Transporter Bill Reconciliation (v0.58.0)

## Implemented
- Added a pure reconciliation calculation that splits supplier payable and transporter payable based on the freight billing mode.
- Freight is counted exactly once: it belongs to the supplier payable when `purchase_bill` is selected, and to the transporter payable when `transporter_bill` is selected.
- Bill entry preview shows Supplier Payable and Transporter Payable separately.
- Payment summary shows Supplier Payable, Transporter Payable, Total Payable, Paid to Date and Outstanding.
- Added tests for both freight modes and invalid amounts.

## Important current limitation
The browser-local payment register is still a single combined register. Payments are not yet tagged to separate supplier and transporter creditors. This version separates payable calculations and exposes the distinction; it does not implement two independent creditor ledgers or separate transporter payment histories. No bank verification or accounting-ledger posting occurs.

## Calculation rule
`Total Payable = Supplier Payable + Transporter Payable`.
The freight amount is allocated to exactly one creditor according to `freightMode`; it is never added to both.
