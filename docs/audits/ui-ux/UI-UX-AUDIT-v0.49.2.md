# Stonexa v0.49.2 — Block Purchase UI/UX audit

## Changes
- Payment dialog now closes with Escape, matching Purchase and Supplier Bill dialogs.
- Background page scrolling is locked while any of the three Block Purchase dialogs is open and restored to its prior value on close/unmount.
- Dialog descriptions are explicitly associated using `aria-describedby` for improved assistive-technology context.

## Scope and limitations
- This is a targeted keyboard/accessibility behavior patch, not a complete visual redesign.
- Focus trapping, focus restoration, screen-reader testing, browser E2E, and mobile-device visual testing remain outstanding.
- Browser-local storage remains unchanged; this is not a multi-user/backend implementation.
