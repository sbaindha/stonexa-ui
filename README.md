# Stonexa ERP — Frontend

React + TypeScript + Vite frontend for granite-factory workflows.

**Live site:** https://sbaindha.github.io/stonexa-ui/ — **Version:** 0.70.0

## Current modules

- **Purchase (Block Purchase)** — Draft → Inward (permanent BLK IDs, Block Yard stock, Inventory Movements) → Supplier Bill (GST-exclusive or GST-inclusive mode, discount/round-off, mandatory variance reason when the bill differs from negotiated valuation, per-TON negotiated vs actual rate) → Payment (incl. advance-extra split when paying more than the bill) → Phase-2 extras (multiple bills, trips, purchase returns, debit/credit notes). Submitting a purchase step shows a summary popup: entries created by this submit, entries already created earlier, and entries still pending, with a button to jump to the next step. Every purchase window has a **?** help button (top-right, next to close) with simple-language guidance.
- **Block Yard, Challan, Finance/Accounting** and the other factory modules from the sidebar.
- **Dark mode** supported (theme toggle).

## Local development

```bash
npm ci
npm run typecheck
npm test
npm run lint
npm run build
npm run dev
```

## Scope and current limitations

- Current application persistence is browser-local (localStorage); it is not shared across users or devices.
- Backend/FastAPI and PostgreSQL are not connected to the frontend.
- Client-side role preview is not a security boundary.
- Demo metrics and some module workflows remain illustrative.
- Do not treat UI checklists or source-level tests as proof of production readiness.

## Documentation

All project Markdown documentation is organized under [docs/](./docs/README.md).

- [Testing reports](./docs/testing/)
- [UI/UX audits](./docs/audits/ui-ux/)
- [Workflow audits](./docs/audits/workflow/)
- [Block Purchase implementation steps](./docs/block-purchase/steps/)
- [Implementation and integrity notes](./docs/implementation/)
- [Release notes](./docs/releases/)
- [Architecture and schema](./docs/architecture/)
- [Accounting](./docs/accounting/)
- [Security and data integrity](./docs/security/)

Historical versioned documents are preserved as records. For the latest verification status, use the newest testing report and current GitHub Actions run rather than assuming an older report applies to the current source.
