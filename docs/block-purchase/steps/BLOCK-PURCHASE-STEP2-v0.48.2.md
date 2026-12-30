# Block Purchase — Step 2: Individual Block Measurement (v0.48.2)

## Scope

Step 2 extends the existing Block Purchase draft. One purchase can contain multiple individually measured granite blocks.

## Captured fields per block

- Temporary block reference (generated for the draft; not the permanent inward Block ID)
- Optional supplier mark/reference
- Length, width and height in feet
- Automatic volume calculation: `Length × Width × Height = CFT`
- Quality: Premium, Good, Standard, Commercial, or Reject / Hold
- Optional image attachment (image files up to 1 MB)
- Optional notes

Users can add, edit and remove block rows before saving the purchase draft. Block rows are stored within their parent purchase draft. Older Step 1 drafts are loaded with an empty block list.

## Business rules

- All three dimensions are required for a block and must be greater than 0 and no more than 500 feet.
- CFT is a measurement/production reference only; it is not used to calculate purchase value.
- Purchase value remains pending until weighment is entered in a later step. The intended formula is `Net TON × negotiated ₹/TON`.
- Temporary references are not permanent inventory IDs. Permanent Block IDs belong to the approved inward workflow.
- This release remains browser-local demo UI. It does not post stock, supplier bills, ledger entries, or payments.

## Known limitations

- Photos are stored as data URLs in localStorage. Browser storage quota may be reached when multiple large photos are attached; the UI shows the existing storage warning if persistence fails. A server/file-storage implementation is required for production use.
- Truck weighment, individual weight allocation, TON conversion, purchase amount and inward are not part of this step.
