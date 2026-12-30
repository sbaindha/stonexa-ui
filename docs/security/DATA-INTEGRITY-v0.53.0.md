# Block Purchase Data Integrity Rules – v0.53.0

1. Purchase, bill and payment dates must be real `YYYY-MM-DD` calendar dates.
2. Temporary block IDs must be non-empty and unique within a purchase (case-insensitive).
3. Purchase IDs must be unique when loading browser-local records.
4. Permanent Block IDs must be unique across loaded purchases (case-insensitive).
5. Supplier invoice numbers must be unique per supplier (case-insensitive), while the current purchase may update its own invoice.
6. Bill numeric fields must be finite and non-negative; taxable amount must be positive and GST rate cannot exceed 100%.
7. Payment records must have valid dates, positive finite amounts, valid payment modes, and unique payment IDs.
8. Inwarded purchases remain protected from ordinary draft deletion and re-inward.

These checks protect a single browser's local data. They are not a substitute for database constraints or transactional ID allocation in a future multi-user backend.
