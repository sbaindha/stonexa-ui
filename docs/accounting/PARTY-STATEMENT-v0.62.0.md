# Stonexa v0.62.0 — Party-wise Ledger Statement

## Implemented
- Added a Party selector to the Supplier & Transporter Ledger.
- Added party-specific statements while retaining the all-party register.
- Added brought-forward balance calculation: Party Master opening balance plus transactions dated before the selected From date.
- Date-range filtering now displays the brought-forward balance and the transactions within the selected period.
- Added browser Print / Save as PDF action and print stylesheet for an A4 landscape statement.
- CSV export filename is party-specific when a single party is selected.
- Party selector includes Supplier / Transporter parties from Party Master even when their opening balance is zero and they have no purchase transactions.

## Calculation convention
Positive balance means payable to the party; negative balance means advance / excess payment. Running balance = brought-forward balance + credits − debits.

## Scope and limitations
- Data remains browser-local and is derived from current Party Master and Block Purchase records.
- Supplier / transporter transactions are still generated from purchase bills and their payment arrays; this is not a full accounting ledger.
- Date-based brought-forward uses the saved bill/payment dates. Records with missing dates are retained in the selected period rather than silently discarded.
- Print / PDF uses the browser print dialog; PDF output depends on the browser's Save as PDF support.
- No backend sync, opening-balance journal posting, manual journal entries, credit/debit notes, or bank reconciliation.
