# Stonexa ERP — Role Navigation Matrix

**Source:** `navGroups` in `src/data.ts`, reviewed at `aa07fc7789408f83efb40f2d7d43cf2cebf7b7b9`.

| Navigation group/page | Owner | Supervisor | Worker |
|---|:---:|:---:|:---:|
| Workspace: Dashboard | ✓ | ✓ | — |
| Workspace: Worker | ✓ | ✓ | ✓ |
| Workspace: Production | ✓ | ✓ | ✓ |
| Workspace: Production Dashboard | ✓ | ✓ | — |
| Factory: Masters | ✓ | — | — |
| Factory: Purchase | ✓ | ✓ | — |
| Factory: Supplier Bills | ✓ | — | — |
| Factory: Block Yard | ✓ | ✓ | — |
| Factory: Polishing | ✓ | ✓ | ✓ |
| Factory: Edge Cutting | ✓ | ✓ | ✓ |
| Factory: Slab Inventory | ✓ | ✓ | — |
| Factory: Stock Movements | ✓ | ✓ | — |
| Factory: Unpolished/Finished Stock | ✓ | ✓ | — |
| Factory: Warehouses, Stock Transfer, Stock Adjustment | ✓ | ✓ | — |
| Factory: Remnants, Tile Inventory, Cut-to-Size, Raw Material | ✓ | ✓ | — |
| Factory: Planning, Production Orders, Cutting Plan, Cutting Entry | ✓ | ✓ | — |
| Factory: Production Batches, Quality, Maintenance | ✓ | ✓ | — |
| Business: Sales, Quotations, Invoices, Dispatch, GST, Payroll, Costing, Block Costing, Cost Reconciliation | ✓ | — | — |
| Business: Enquiries, Attendance, Worker Performance, Reports | ✓ | ✓ | — |
| Accounting: Accounting, Journal, Ledger, Party Ledgers, Chart of Accounts, Financial Statements, Reconciliation | ✓ | — | — |
| Accounting: Stock Movements (shared page) | ✓ | ✓ | — |
| Administration: Company, Branches, Users, Roles, Audit Log, Settings | ✓ | — | — |

## Security boundary
This is a frontend navigation visibility matrix, not a complete authorization policy. Hiding a page in the UI does not secure its data or APIs. Production authorization must be enforced server-side for every read/write operation, with company/branch scoping and audit logging.
