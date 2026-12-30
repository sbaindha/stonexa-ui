# Stonexa v0.48.3 — Block Purchase Step 3: Weighment

## Implemented
- Added two weighment methods: individual block weight and truck gross/tare.
- All weights are entered in TON.
- Individual mode captures TON against each block.
- Truck mode calculates `Net Weight = Gross Weight - Tare Weight` and captures block-wise allocations.
- Truck allocations must reconcile with truck net weight within 0.01 TON before a partially/completely entered weighment can be saved.
- Shows total entered TON and indicative purchase value (`TON × negotiated ₹/TON`).
- Preserves v0.48.2 drafts; older block records receive an empty `weightTon` field on load.
- Switching weighment mode clears prior per-block weights to prevent accidental mixing of methods. Truck gross/tare values are cleared when switching back to individual mode.

## Business rules / limitations
- A draft may still be saved without entering any weighment values.
- Once any weighment value is entered, every block must have a positive TON value.
- Truck mode requires positive gross, non-negative tare, positive net, and allocation reconciliation within 0.01 TON.
- No inventory is increased, no inward is approved, and no supplier bill/payment/accounting entry is posted.
- This is browser-local demo persistence only; no backend or database integration.
- Purchase amount shown is indicative and does not include freight, loading, taxes, deductions, or other expenses.

## Not included
- Weighbridge slip/document upload, scale integration, multiple truck trips, partial truck-to-block allocations across trips, approval workflow, and audit-grade immutable weighment records.
