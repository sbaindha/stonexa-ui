# STONEXA Purchase Flow Fixes v0.67.1

## Fixed
- Supplier bill GST preview now uses the actual supplier invoice taxable amount, matching the invoice total and supplier payable calculation.
- Removed the previous preview calculation based on negotiated block valuation, which could display a GST amount inconsistent with the actual invoice.

## Remaining Phase 1 work
- Explicit advance-to-invoice adjustment records and allocation history are not yet implemented; existing advances are currently included in supplier paid totals.
- End-to-end accounting reconciliation across purchase bills, payment vouchers, supplier ledger and posted journal needs further validation.

## Validation
- Source-level change reviewed. Automated typecheck, tests and production build have not been run in this environment.
