# STONEXA Purchase Flow Fixes v0.67.1

## Fixed
- Supplier bill GST preview now uses the actual supplier invoice taxable amount, matching the invoice total and supplier payable calculation.
- Removed the previous preview calculation based on negotiated block valuation, which could display a GST amount inconsistent with the actual invoice.

## Remaining Phase 1 work
- Explicit advance-to-invoice adjustment records and allocation history are not yet implemented; existing advances are currently included in supplier paid totals.
- End-to-end accounting reconciliation across purchase bills, payment vouchers, supplier ledger and posted journal needs further validation.

## GST and landed-cost clarification
- `supplierBillAmounts().landedTotal` represents inventory landed cost: taxable purchase value plus non-GST expenses. GST remains separate and is not capitalized into block landed cost.
- `invoiceTotal` continues to include GST, and `supplierOutstanding()` continues to use invoice total plus separately payable expenses less payments. This keeps tax treatment separate from inventory valuation without understating supplier payable.

## Validation
- Added regression coverage for GST exclusion from landed cost and separate supplier payable calculation. CI runs typecheck, tests, lint and production build.


## Purchase return validation hardening (2027-01-01)
- Purchase returns now require a finite, strictly positive TON weight and a finite, strictly positive amount; zero, negative and non-numeric values are rejected instead of being silently normalized to zero.
- Purchase return IDs must be present and unique within a purchase, preventing ambiguous voucher posting and reversal references.
- Invalid return rows are excluded from cumulative returned-weight and returned-amount checks until corrected.
- Regression tests cover zero/negative weights, negative amounts and duplicate return IDs.


## Atomic purchase inward (2027-01-01)
- Purchase draft status, Block Yard stock rows and the corresponding inventory IN movement entries are now committed in one rollback-capable local-storage transaction.
- If any write fails or an existing duplicate movement is detected, the inward is not completed and no partial purchase/Yard/Inventory update is reported as successful.
- Regression tests cover a multi-block inward, duplicate movement rejection and rollback after a storage write failure.


## Block Purchase voucher posting hardening (2027-01-01)
- Supplier bill, transporter bill, TDS, payment and reversal vouchers now commit the accounting voucher row, derived ledger row and balanced journal in one rollback-capable transaction.
- A storage or journal validation failure no longer leaves a partially posted accounting voucher or ledger row.
- Existing idempotent retry handling remains: a retry returns the prior voucher ID only when its accounting row, ledger row and journal are all present.


## Persisted purchase return integrity (2027-01-01)
- Stored return rows are now loaded only when ID, date, block ID, positive finite TON weight, positive finite amount and reason are valid.
- Optional voucher/movement metadata must be strings when present; malformed rows are quarantined with the existing corrupt-record backup path rather than included in payable summaries.
- Regression tests cover missing/invalid dates, block identity, zero/negative/non-finite weights, zero amounts, missing reasons and malformed voucher references.


## Aggregate supplier adjustment ceiling (2027-01-01)
- Validation now checks purchase returns and supplier credit notes together against the total gross supplier-bill payable, in addition to each existing per-block and per-note limit.
- This prevents separately valid returns and credit notes from cumulatively reducing supplier payable below zero and posting excessive AP credits.
- Debit notes remain payable increases and are not counted against the credit-adjustment ceiling.
- Regression coverage includes a purchase return plus a credit note whose combined amount exceeds the bill total although each adjustment individually fits its own limit.


## Purchase adjustment voucher revisions (2027-01-01)
- Editing the amount, date or other voucher-defining details of an existing purchase return or supplier debit/credit note now reverses the previously posted voucher and posts a replacement.
- Unchanged records retain their existing voucher and are not reposted; deleted records continue to reverse their prior voucher.
- Voucher references are cleared during reversal and replaced only after the new voucher posts successfully, with the existing rollback path restoring references if a later operation fails.
- Regression tests cover edited purchase return and supplier credit-note amounts.


## Purchase return stock availability (2027-01-01)
- Purchase returns now check the current append-only inventory movement balance for the specific permanent block, not only the originally purchased weight.
- Multiple new returns for the same block are checked cumulatively; a return that would make on-hand TON negative is rejected before the combined purchase, yard and movement commit.
- Editing a posted return reverses its prior OUT movement and posts a replacement movement; deleting a return reverses the old movement. Both paths preserve an auditable movement history.
- Unchanged returns reuse their existing movement ID without duplicate posting. Regression tests cover insufficient stock, edited weights, unchanged retries, removals and cumulative multi-return limits.
