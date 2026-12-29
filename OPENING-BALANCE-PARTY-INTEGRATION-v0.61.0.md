# Stonexa v0.61.0 — Opening Balance & Party Integration

## Included
- Party Master now has an `Opening balance (₹)` field. Positive means payable/credit balance; negative means advance/debit balance.
- Supplier and transporter creditor opening balances are included in the browser-local creditor register.
- Separate transporter bills now accept a transporter / firm name in addition to transporter bill number.
- Creditor entries resolve exact normalized party-name matches to Party Master IDs. Unmatched names remain visible as name-based identities; no fuzzy auto-merging is performed.
- Ledger CSV includes the resolved Party ID / mapping key.
- Existing saved purchase bills without transporter names remain readable and appear as `Unmapped transporter` until edited.

## Limitations
- This is a frontend/browser-local derived register, not a posted double-entry accounting ledger.
- Opening balance is a single current value per party, not a dated opening voucher or financial-year migration.
- Matching is exact after trimming/case/space normalization. Existing supplier names must match the Party Master name to map to its ID.
- No dedicated transporter master ID is stored on old purchase records. Add the transporter name to new or edited separate transporter bills and maintain a matching Party Master record of type Transporter (or Both).
- No backend, multi-user sync, audit-safe journal, debit/credit notes, or reversal workflow is included.
