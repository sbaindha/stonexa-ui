# Stonexa ERP Documentation

## Current reference documents
1. [Current project status](./CURRENT-STATE.md) — verified scope, persistence and limitations.
2. [Architecture](./ARCHITECTURE.md) — current frontend structure and data-flow boundaries.
3. [Page inventory](./PAGE-INVENTORY.md) — navigation groups and role visibility.
4. [Accounting current-state](./accounting/ACCOUNTING-CURRENT-STATE.md) — journal, voucher, ledger and posting rules.
5. [Production costing rules](./production/PRODUCTION-COSTING-RULES.md) — volume allocation, waste treatment and approval posting.
6. [Roadmap](./ROADMAP.md) — completed, in-progress and deferred work.
7. [Role navigation](./ROLE-NAVIGATION.md) — frontend navigation matrix.
8. [Change history PR #26–#74](./releases/CHANGE-HISTORY-PR-26-49.md) — material changes and verification evidence.
9. [Testing report v0.75.0](./testing/TESTING-REPORT-v0.75.0.md) — production approval and costing verification.

10. [Machine costing test report](./testing/TESTING-REPORT-MACHINE-COSTING.md) — separate cutting/polishing machine hours, rates and calculation coverage.\n\n## Historical documentation
- [Block Purchase steps](./block-purchase/steps/)
- [UI/UX audits](./audits/ui-ux/)
- [Workflow audits](./audits/workflow/)
- [Implementation notes](./implementation/)
- [Purchase flow notes](./purchase/)
- [Accounting notes](./accounting/)
- [Calculation rules and schema draft](./architecture/)
- [Security notes](./security/)
- [Testing reports](./testing/)
- [Release notes](./releases/)
- [Maintenance notes](./maintenance/)

## Maintenance rules
- Versioned v0.4x–v0.6x reports are historical snapshots; older “pending” or “implemented” statements are not necessarily current.
- Check latest `main` source and CI before relying on a status after subsequent code changes.
- Update the relevant current guide and change history in the same PR as every material code change.
- Keep automated CI, local tests, browser/manual checks and device checks clearly distinguished.
- Never describe localStorage as server-backed, cross-device synchronized or database-transaction-safe.
- Do not claim print/PDF visual verification without an actual browser print/PDF test.
