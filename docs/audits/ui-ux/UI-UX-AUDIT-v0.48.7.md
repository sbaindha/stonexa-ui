# UI/UX Audit — v0.48.7

- Payment action appears only after inward and supplier bill save.
- Payment form separates date, amount, mode, transaction reference and notes.
- Summary keeps payable, paid-to-date and outstanding visible together.
- Payment history lists every recorded payment.
- Register exposes paid and outstanding amounts for quick review.
- Validation blocks non-positive amounts and amounts above outstanding.
- Legacy localStorage entries without payments remain readable.
- Remaining: payment edit/reversal, role-specific approve/post permissions, backend concurrency, bank verification, accounting voucher integration and browser/E2E accessibility testing.
