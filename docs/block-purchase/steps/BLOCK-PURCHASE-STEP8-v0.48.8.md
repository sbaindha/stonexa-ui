# Stonexa v0.48.8 — Block Purchase Step 8: Reports & Analytics

## Scope
- Purchase summary filtered by status and text search (purchase ID, supplier, granite, location, invoice number).
- Summary metrics: purchase count, block count, recorded TON, block valuation, invoice total, additional expenses, paid and outstanding.
- Supplier-wise grouped summary: purchases, blocks, TON, block valuation, paid and outstanding.
- Purchase-level CSV export and block-wise CSV export, both respecting active filters.
- CSV output includes UTF-8 BOM for spreadsheet compatibility and quotes/escapes cell values.

## Calculation rules
- Recorded TON = sum of block-level weight values.
- Block valuation = recorded TON × negotiated rate.
- Invoice total = taxable bill value + calculated GST.
- Additional expenses = freight + loading + royalty + other expense.
- Outstanding = max(0, invoice total + additional expenses − recorded payments).
- Records without a supplier bill contribute zero to invoice and outstanding totals; they are not treated as paid or invoiced.

## Limitations
- Browser-local demonstration data only. No server, database, accounting, GST return, or inventory posting.
- CSV is an export, not an Excel workbook. Date-range filtering, PDF reports, and supplier-wise grouped statements are not included in this step.
