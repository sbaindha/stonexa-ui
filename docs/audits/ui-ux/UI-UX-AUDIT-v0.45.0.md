# UI/UX Audit — v0.45.0

## Scope
Frontend-only review of module record tables and their controls. Backend, database schema, API and authentication sources were not modified.

## Changes
- Added a selectable page size (10, 25 or 50 rows) to module record tables.
- Added a one-click Clear filters control when search/status/month filters are active.
- Improved filtered-result count wording and made the CSV export accessible by name.
- Explicitly marked row action buttons as non-submit controls to avoid accidental form submission in nested contexts.
- Improved responsive wrapping and touch target sizing for table actions and pagination controls.
- Preserved existing search, sorting, status/month filtering and CSV export behaviour.

## Remaining UI work
- Browser-level verification across all module pages and viewport sizes.
- Verify table cell content and action labels for each module's data schema.
- Review dashboard, master pages, production/worker screens, and remaining responsive states in subsequent versions.
