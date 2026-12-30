# Stonexa v0.48.0 — Block Purchase Step 1

## Implemented
- Replaced the generic purchase-order placeholder screen with a dedicated Block Purchase workspace.
- Added a Step 1 purchase form for date, supplier, granite type, purchase location, negotiated rate per TON, negotiator, payment terms, loading responsibility, transport responsibility and notes.
- Added required-field and positive negotiated-rate validation.
- Added local browser draft persistence, draft register, delete action and activity logging.
- Added responsive form layout and Hindi/English labels.

## Deliberate scope boundary
- This step saves a browser-local draft only. It does not post stock, create a supplier bill, create accounting entries or calculate a purchase amount because block weights are not yet captured.
- Step 2 will add individual block measurements to a saved draft. Weighment and TON-based amount calculation follow in later steps.
- Supplier and granite are free-text in this first step; master-data selectors can be connected in a later refinement after the base workflow is established.
