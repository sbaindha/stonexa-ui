# Block Purchase — Step 6: Supplier Bill & Additional Expenses (v0.48.6)

## Implemented
- Supplier invoice/bill number and bill date on inwarded purchase records.
- Taxable invoice value and configurable GST percentage; GST and invoice total are calculated in the UI.
- Separate freight, loading, royalty and other-expense fields.
- Indicative landed cost = taxable invoice value + calculated GST + separately entered expenses.
- Reconciliation display comparing taxable supplier bill value with block-wise TON × negotiated-rate valuation.
- Bill status in the purchase register; bill capture is available after inward only.
- Existing v0.48.5 localStorage records remain readable; `supplierBill` is optional.

## Accounting safeguards
- Freight/loading/royalty/other expenses are kept separate from block valuation and invoice GST.
- The UI warns when taxable invoice value differs from block valuation; it does not silently adjust either value.
- Do not enter an expense twice if already included in the negotiated rate or supplier invoice.
- This is a browser-local UI workflow only. It does not create a supplier ledger, GST return entry, payable, payment, or stock/costing journal.

## Not included
- Multiple invoices against one purchase, credit/debit notes, TDS, reverse charge, GST input eligibility, expense allocation by block, document attachment storage, accounting posting, or backend persistence.
