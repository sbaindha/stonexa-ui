# Stonexa v0.50.0 — Block Purchase dialog accessibility

## Implemented
- Added a keyboard focus trap to Purchase, Supplier Bill, and Supplier Payment dialogs. Tab and Shift+Tab remain inside the active dialog.
- Focus moves into the dialog when it opens and returns to the previously focused element when it closes.
- Added `aria-describedby` to the Purchase dialog, associating its visible description with the dialog (the Bill and Payment dialogs already had this association).
- Added a programmatic focus target to each dialog so focus remains valid if a dialog has no enabled controls.

## Scope and limitations
- This is a targeted keyboard-accessibility improvement, not a complete visual redesign.
- Automated browser interaction, screen-reader testing, and device-level responsive visual testing have not been run.
- Data remains browser-local; there is no server-side persistence, real stock posting, accounting ledger integration, or multi-user concurrency control.
