# Block Purchase — Step 4: Block-wise Purchase Valuation (v0.48.4)

## Scope
- Calculates each block's indicative purchase amount as `Block Weight (TON) × Negotiated Rate (₹/TON)`.
- Displays block-wise weight, common negotiated rate, calculated amount and pending-weight status.
- Shows total weighed quantity and total indicative purchase amount.
- Keeps valuation derived from saved draft inputs; no separate amount entry can drift from the weight/rate calculation.

## Business rules
- Purchase quantity is TON; CFT remains a dimensional/production reference only.
- The negotiated rate entered in Step 1 is applied consistently to each block in this purchase.
- A block without a valid positive TON weight is marked pending and receives no line amount.
- Total amount is the sum of valid block amounts, equivalently total valid TON × negotiated rate.
- Additional costs such as freight, loading, royalty, GST or other charges are excluded unless explicitly included in the negotiated rate. They are not silently added or double-counted.
- This is a browser-local draft estimate only. It does not create a supplier bill, ledger entry, payable, inventory receipt or stock posting.

## Validation carried forward
- Existing weighment validation still requires all block weights when any weighment has been entered.
- Truck gross minus tare must be positive and allocated block weights must reconcile within 0.01 TON before saving a weighment-bearing draft.
