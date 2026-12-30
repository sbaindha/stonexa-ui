# Stonexa v0.56.0 — Block Purchase Charge Calculations

## Confirmed formulas

- Block purchase amount = Block weight (TON) × negotiated purchase rate (₹/TON).
- GST = Block purchase amount × GST percentage / 100. GST base excludes royalty and transportation.
- Royalty = Total block weight (TON) × royalty rate (₹/TON).
- Transportation = Total block weight (TON) × transport rate (₹/TON/KM) × distance (KM).
- Shared trip charges continue to be allocated among blocks in the same vehicle trip by TON weight. Separate trips are not mixed.

## UI changes

- Purchase amount is calculated from block weights and negotiated rate; it is read-only in the supplier bill step.
- GST rate, royalty rate, transport rate and transport distance are entered separately.
- Computed royalty and transport amounts are shown in the bill summary and saved as amounts for payment/landed-cost calculations.
- Freight billing mode remains: purchase bill or separate transporter bill, preventing the same transport amount from being counted twice in supplier invoice total.

## Scope and limitations

This is a frontend/browser-local workflow. It does not post GST returns, accounting ledgers, transporter payables, or inventory valuation to a backend. GST eligibility/ITC and statutory royalty rules must be configured/verified against the actual invoice and applicable rules before production accounting use.
