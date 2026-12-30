# Stonexa ERP — Frontend

React + TypeScript + Vite frontend for granite-factory workflows.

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
