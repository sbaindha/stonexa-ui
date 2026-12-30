# STONEXA Purchase Flow Fixes v0.67.0

## Fixed
- Supplier bill taxable amount is now an editable actual-invoice input rather than being forcibly replaced by TON × negotiated rate.
- The calculated block valuation and actual invoice taxable value are displayed separately, with an explicit variance.
- GST and supplier payable calculations use the actual invoice taxable value.
- Block Yard landed cost allocation uses actual taxable invoice value (allocated by block TON) and shared non-GST costs, including the invoice-versus-negotiated valuation variance.
- Supplier advances can be recorded after inward and before the supplier bill exists.
- Advance payments are posted through the existing voucher flow and included in the supplier's paid total when the bill is later recorded; bill save prevents the supplier payable from being revised below advances already paid.
- Payment history can be opened for inwarded purchases even when the supplier bill is pending.

## Still not implemented / not production-ready
- Multiple supplier invoices against one purchase: current persisted model still has one `supplierBill` per purchase.
- Multiple trips / vehicles grouped under a single purchase order: represent each trip as a separate purchase record for now.
- Purchase return, debit note and credit note lifecycle.
- Configurable TDS and GST input-credit eligibility / statutory tax treatment.
- File attachment storage and immutable audit-grade document retention.
- Server-side atomic transactions, concurrency locking, multi-user synchronization and bank verification. Browser localStorage cannot provide these guarantees.
- Full automated/browser end-to-end validation; dependency installation timed out in this environment.

## Validation
- `npm ci --ignore-scripts --no-audit --no-fund` attempted twice; timed out.
- `npm run typecheck`, `npm test`, `npm run lint` and `npm run build` could not be run because dependencies were not installed completely.
