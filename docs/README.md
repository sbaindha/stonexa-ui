# Stonexa Documentation Index

This index groups the project's historical and current Markdown records. Versioned reports are retained as history; their presence does not mean every described feature remains current or production-ready.

## Existing project guides
- [Architecture](./ARCHITECTURE.md)
- [Page inventory](./PAGE-INVENTORY.md)
- [Development roadmap](./ROADMAP.md)
- [Role navigation matrix](./ROLE-NAVIGATION.md)

## Versioned documentation

### Block Purchase steps
- [Steps 1–12 and incremental updates](./block-purchase/steps/)

### Testing and verification
- [Testing reports](./testing/)

### Audits
- [UI/UX audits](./audits/ui-ux/)
- [Workflow audits](./audits/workflow/)

### Implementation
- [Frontend integrity/audit/transaction notes](./implementation/)

### Accounting and purchase
- [Accounting and reconciliation notes](./accounting/), including [production cost voucher reconciliation](./accounting/PRODUCTION-COST-RECONCILIATION.md) and approval-to-journal posting rules
- [Production machine hourly costing](./production/PRODUCTION-MACHINE-COSTING.md) — Machine Master component rates, separate Worker running hours, machine/electricity breakdown and costing rules.
- [Purchase flow fixes](./purchase/)

### Architecture and security
- [Database schema and calculation rules](./architecture/)
- [Role and data-integrity notes](./security/)

### Release and maintenance
- [Release notes](./releases/)
- [Maintenance fixes](./maintenance/)

## How to read the history
1. Start with the newest testing report for the relevant version.
2. Read the matching implementation or audit note for scope.
3. Check current source code and the latest CI run before treating a historical statement as current.
4. Older v0.4x–v0.6x documents are immutable historical snapshots; they are not a single cumulative specification.
