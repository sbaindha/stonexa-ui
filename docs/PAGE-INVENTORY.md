# Stonexa ERP — Current Page Inventory

**Source:** `navGroups` in `src/data.ts`, reviewed at `aa07fc7789408f83efb40f2d7d43cf2cebf7b7b9`.  
This lists navigation entries and frontend role visibility; it does not certify every workflow as complete or production-ready.

Role abbreviations: **O** = Owner, **S** = Supervisor, **W** = Worker.

## Workspace
| Page | Roles |
|---|---|
| Dashboard | O, S |
| Worker | O, S, W |
| Production | O, S, W |
| Production Dashboard | O, S |

## Factory Operations
| Page | Roles |
|---|---|
| Masters | O |
| Purchase | O, S |
| Supplier Bills | O |
| Block Yard | O, S |
| Polishing | O, S, W |
| Edge Cutting | O, S, W |
| Slab Inventory | O, S |
| Stock Movements | O, S |
| Unpolished Stock | O, S |
| Finished Slabs | O, S |
| Warehouses | O, S |
| Stock Transfer | O, S |
| Stock Adjustment | O, S |
| Remnants | O, S |
| Tile Inventory | O, S |
| Cut-to-Size | O, S |
| Raw Material | O, S |
| Planning | O, S |
| Production Orders | O, S |
| Cutting Plan | O, S |
| Cutting Entry | O, S |
| Production Batches | O, S |
| Quality | O, S |
| Maintenance | O, S |

## Business
| Page | Roles |
|---|---|
| Sales | O |
| Quotations | O |
| Invoices | O |
| Dispatch | O |
| Enquiries | O, S |
| GST | O |
| Attendance | O, S |
| Payroll | O |
| Worker Performance | O, S |
| Reports | O, S |
| Costing | O |
| Block Costing | O |
| Cost Reconciliation | O |

## Accounting
| Page | Roles |
|---|---|
| Accounting | O |
| Journal | O |
| Ledger | O |
| Party Ledgers | O |
| Chart of Accounts | O |
| Financial Statements | O |
| Reconciliation | O |
| Stock Movements (shared page ID) | O, S |

## Administration
| Page | Roles |
|---|---|
| Company | O |
| Branches | O |
| Users | O |
| Roles | O |
| Audit Log | O |
| Settings | O |

## Notes
- Stock Movements is listed in both Factory Operations and Accounting navigation groups but uses one shared page ID.
- Accounting has separate navigation entries rather than one tab-only page.
- Navigation visibility does not prove that a page's full workflow is implemented.
- These role lists mirror frontend navigation metadata; they are not server-side access controls.
- Update this file whenever `navGroups` in `src/data.ts` changes.
