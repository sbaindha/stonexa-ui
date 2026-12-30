# Stonexa v0.51.0 — Block Purchase Responsive UI/UX Audit

## Implemented
- Added accessible named scroll regions to block details, weight allocation, and block valuation tables so keyboard users can focus and horizontally scroll wide data.
- Added visible focus indicators to the horizontal table regions.
- Improved touch target height for row actions.
- Improved small-screen dialog sizing with dynamic viewport and safe-area padding.
- Kept modal actions visible using a sticky action row on small screens.
- Preserved horizontal table scrolling rather than compressing dense factory/purchase data into unreadable columns.

## Not claimed as tested
- No real browser screenshot or device testing was performed.
- No automated browser/E2E run was performed.
- Full build, Vitest and ESLint are not claimed as passed in this environment.

## Manual verification still required
1. Desktop widths 1280px and 1440px.
2. Tablet widths 768px and 900px.
3. Mobile widths 360px, 390px and 430px.
4. Keyboard focus into each table region and horizontal scrolling.
5. Long Purchase, Bill and Payment dialogs with sticky action row.
