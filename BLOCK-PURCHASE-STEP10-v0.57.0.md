# Block Purchase – Step 10 (v0.57.0)

## Block-wise landed cost breakup

The supplier bill workspace now shows a per-block cost breakdown using the negotiated purchase rate and each block's recorded TON weight.

- Purchase value = block TON × negotiated ₹/TON rate.
- GST = purchase value × GST percentage; displayed separately and excluded from inventory landed cost.
- Royalty = block TON × royalty rate per TON.
- Transport = block TON × transport rate per TON per KM × distance KM.
- Loading and other shared expenses are allocated by TON across blocks in this purchase trip. The final row absorbs paise rounding so the allocated total reconciles.
- Landed cost = purchase value + royalty + transport + allocated loading/other expenses.
- Landed ₹/TON = landed cost ÷ block TON.

This screen models the blocks in the current purchase draft as one vehicle/trip pool. Multiple trips inside one purchase are not introduced in this step.

## Validation

The calculation rejects an empty block list, blank IDs, non-positive block weights, negative negotiated rates/charges, GST outside 0–100%, and negative distance or shared expenses. GST remains a separate amount and is not added to block landed cost.
