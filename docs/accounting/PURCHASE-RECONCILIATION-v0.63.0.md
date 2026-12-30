# Stonexa ERP v0.63.0 — Purchase Register & Creditor Ledger Reconciliation

## Implemented
- Added a Bill Reconciliation view alongside the existing Supplier & Transporter Party Ledger.
- Reconciles each inwarded purchase bill separately for supplier and transporter.
- Supplier payable = taxable amount + GST + loading + royalty + other expense + freight only when freight is included in the purchase bill.
- Transporter payable = freight only when freight is configured as a separate transporter bill.
- Shows supplier and transporter payable, recorded payments and outstanding independently.
- Detects duplicate supplier invoice numbers within the same supplier and duplicate transporter bill numbers.
- Warns for missing supplier invoice number, missing transporter identity, missing transporter bill number and overpayments.
- Existing ledger view remains available; refresh reloads the locally stored purchase and party records.
- Fixed/confirmed removal of the undefined `filtered` identifier in CreditorLedger KPI footnotes; the current component uses `visibleEntries`.

## Integrity and scope
- Reconciliation is a derived, read-only view. It does not edit, delete, post or auto-correct purchase/payment records.
- Reconciliation includes only purchases with status `Inwarded` and a saved supplier bill.
- Duplicate supplier invoice matching is scoped to normalized supplier name + invoice number. Transporter bill matching uses normalized transporter bill number.
- Data is read from browser localStorage. This is not an immutable accounting subledger, external ledger audit, cross-device lock or backend reconciliation.
- Negative outstanding means recorded payments exceed the derived payable; it is retained and flagged rather than silently clamped.

## Validation
- Added unit tests for separate supplier/transporter amounts, purchase-bill freight inclusion, duplicate/missing/overpayment warnings, and exclusion of draft/unbilled records.
- Full test/build execution was not completed in this environment: dependency installation timed out, and the global TypeScript check could not resolve the incomplete local type packages. Run `npm ci`, `npm test`, and `npm run build` in a fully provisioned environment before production use.
