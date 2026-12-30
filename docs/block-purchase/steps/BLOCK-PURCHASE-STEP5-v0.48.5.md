# Block Purchase — Step 5: Purchase Inward & Permanent Block ID (v0.48.5)

## Implemented in the frontend demo
- Added an inward confirmation panel to the existing Block Purchase draft workflow.
- Inward confirmation requires at least one block, valid positive dimensions for every block, and a valid positive TON weight for every block.
- Truck weighment must reconcile gross minus tare with block allocations within 0.01 TON.
- On confirmation, the purchase is marked `Inwarded` and each block receives a permanent sequential ID in the `BLK-YYYY-####` format.
- Existing permanent IDs are retained when an inwarded purchase is encountered in the local data; the register displays Draft/Inwarded status and prevents editing an inwarded purchase from the register.
- Purchase draft data and permanent IDs remain stored in browser localStorage.

## Important boundary
This is a frontend workflow simulation. It does not create a real approval record, warehouse stock ledger transaction, supplier bill, accounting voucher, or server-side unique ID. Multiple users/devices are not synchronized. A production backend must enforce transaction-safe ID allocation, role-based approval, immutable inward records, and idempotent stock posting.

## Business rules carried forward
- Purchase value remains based on TON × negotiated rate.
- CFT remains a measurement/production reference and does not determine purchase value.
- Truck allocation must reconcile within 0.01 TON before inward.
- Permanent Block ID is assigned only on inward confirmation, not when a draft is first created.
