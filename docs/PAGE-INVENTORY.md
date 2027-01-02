# Stonexa ERP — Page Inventory & Navigation Structure

_Status: UI/UX phase (database/backend stopped until UI is complete and approved)._
_Version: 0.71.0 · 2 Jan 2027 · Demo data in browser localStorage only._

## Standard module pattern (same for every module)

To avoid a new layout per module, every transactional module follows one reusable pattern:

1. **List** — metrics cards, Search, Status/Type filter dropdown, sortable table.
2. **Add / Edit** — simple entry form (modal); known-value columns become dropdowns.
3. **Details** — View (eye) dialog with all fields + activity timeline.
4. **Movement / Transfer** — stock movement & transfer screens where stock moves.
5. **History** — activity timeline (create/edit/delete with user + time) and the
   append-only Stock Movements ledger (Purchase → … → Customer chain).

Reusable components only: `ModuleWorkspace` (list/form/details), `MastersWorkspace`
(master lists/forms), `ProductionTask` (cutting workflow), `WorkerHome` (operator).

### Exemplar — Block Yard (pattern applied first)

| Pattern part | Screen | Where |
|---|---|---|
| Block List (search, filters, status) | Block Yard list + metrics | `blockYard` module |
| Add Block (simple entry form) | Add/Edit form modal | `blockYard` module |
| Block Details (dimensions, cost, supplier) | View dialog | Columns: Dimensions, Weight, Yard Location, Status, **Supplier**, **Landed Cost** |
| Stock Movement (location & transfer) | Movements + transfers | `stockMovements`, `stockTransfer` modules |
| Block History (Purchase → Production) | Activity timeline in View + movements chain | `logActivity` entries, TXN-9001…9008 seeds |

## Page inventory (58 navigation pages)

Roles: **O** = Owner, **S** = Supervisor, **W** = Worker (Operator). Every module
screen carries List + Add/Edit form + View details; History comes from the View
activity timeline unless noted.

### WORKSPACE (4)

| Page | Roles | Pattern notes |
|---|---|---|
| Dashboard (Owner) | O, S | KPIs, Production Trend chart (periods), donut, Factory Intelligence, approvals |
| Worker Home | O, S, W | Operator tasks, Scan QR, Report issue |
| Production Task | O, S, W | Cutting workflow: per-slab L/W/T (ft/in), custom mm thickness, grade + QC + cost per slab, leftover & waste |
| Production Dashboard | O, S | Plant status by block/batch/machine |

### FACTORY OPERATIONS (24)

| Page | Roles | Pattern notes |
|---|---|---|
| Masters | O | 10 master tabs: Granite, Parties, Machines, Units, Employees, Products, Processes, Thicknesses, Cost Heads, Rates |
| Purchase | O | PO list + form; Received creates Block Yard row; Pending creates approval |
| Supplier Bills | O | Bill/PO/amount/GST/status |
| Block Yard | O, S | Exemplar module above |
| Polishing | O, S, W | Manual (labour) vs Automatic (machine) orders; lifecycle + rework as separate expense |
| Edge Cutting | O, S, W | Edge/finishing jobs |
| Slab Inventory | O, S | Full slab record: trace (block/batch), finish, grade, location, cost + rate, volume + weight |
| Stock Movements | O, S | Append-only ledger, view-only (system transactions) |
| Unpolished Slab Stock | O, S | Pending Polishing / in-progress stock |
| Finished Slab Stock | O, S | Available for Sale / Reserved |
| Warehouse Management | O, S | Company → Branch → Factory → Warehouse → Yard/Zone/Row/Rack hierarchy |
| Stock Transfer | O, S | From/To location; save creates approval |
| Stock Adjustment | O, S | Adjustment entries; save creates approval |
| Remnant / Scrap | O, S | Leftover returns + scrap by type/quantity |
| Tile Inventory | O, S | Phase-2 placeholder (Future) |
| Cut-to-Size | O, S | Phase-2 placeholder (Future) |
| Raw Material | O, S | Blades/consumables stock |
| Production Planning | O, S | Plan vs actual, operations column |
| Production Orders | O, S | Order lifecycle Draft → … → Completed; supervisor + remarks |
| Cutting Plan | O, S | Kerf, direction, planned cuts, expected output/waste |
| Cutting Entry | O, S, W | Actual times/blades/slabs/downtime/power |
| Production Batches | O, S | Batch → Order → Block → Machine → Process trace |
| Quality Control | O, S | Per-slab parameters; FINAL RESULT Pass/Rework/Reject; grades A/B/C configurable |
| Maintenance | O, S | Machine service / breakdown / maintenance |

### BUSINESS (12)

| Page | Roles | Pattern notes |
|---|---|---|
| Sales | O | Orders; Dispatched syncs slab stock down |
| Quotations | O | Quote list + form |
| Invoices | O | Invoice list + GST amounts |
| Dispatch & Transport | O | LR/vehicle/destination (Owner-only per role matrix) |
| Enquiries | O, S | Customer enquiries |
| Attendance | O, S | Check-in/out, shift |
| Payroll | O | Earnings/deductions/net pay |
| Worker Performance | O, S | Slabs vs target, efficiency %, shift |
| Reports | O, S | Production / Stock / Costing / Sales reports (RPT-001…004) |
| Costing & Profit | O | Job cost components + profit; block/cutting/polishing split |
| Block Costing | O | Per-block cost heads → total cost, cost/sq.ft |
| Cost Reconciliation | O | Allocated vs actual, variance |

### ACCOUNTING (12)

| Page | Roles | Pattern notes |
|---|---|---|
| Accounting | O | Finance workspace landing / chart of accounts |
| Chart of Accounts | O | Account codes, groups, opening and current balances |
| Journal | O | Posted double-entry journal; balanced entries only |
| Payment Voucher | O | Debit selected expense/party ledger and credit Cash/Bank; frontend journal posting |
| Receipt Voucher | O | Debit Cash/Bank and credit selected receipt ledger; frontend journal posting |
| Contra Voucher | O | Transfer between two active Cash/Bank asset ledgers; frontend journal posting |
| Ledger | O | Account-wise opening, movement and closing balances |
| Financial Statements | O | Balance sheet and income/expense summary |
| Bank Reconciliation | O | Statement lines with manual verification of suggested matches |
| Production Cost Reconciliation | O | Reclassify posted source expenses against approved production jobs |
| Inventory Ledger | O | Append-only inventory IN / OUT / ADJUST movements |
| GST Reports | O | Taxable value / GST / filing status |

### ADMINISTRATION (6)

| Page | Roles | Pattern notes |
|---|---|---|
| Company & Branches | O | Company profile |
| Branch Setup | O | Branch code/name/company/city/type |
| Users | O | User list |
| Roles & Permissions | O | Role access levels |
| Audit Log | O | System audit entries |
| Settings | O | Preferences |

Plus: **Login** screen (demo auth, role preview switcher) and role-specific
dashboards (Owner / Supervisor / Worker variants of the same shell).

## Responsive (Desktop + Android Mobile)

- Desktop-first layout; at ≤760px the sidebar becomes an off-canvas drawer with a
  burger toggle, grids stack, tables scroll within their panel.
- Coarse-pointer (touch) devices get ≥40px touch targets (buttons, tabs, row actions).
- Reduced-motion media query disables transitions/animations.
- **Pending:** real Android device/emulator pass — CSS breakpoints are in place,
  but no emulator exists in the current tooling; do a device check before sign-off.

## Decision log

- Database/backend **stopped** until complete UI/UX is finished and approved
  (then Backend Step 2: FastAPI + PostgreSQL-ready schema — see `docs/ROADMAP.md`, `SCHEMA.md`).
- One design pattern for all modules (List → Form → Details → Movement → History);
  new screens reuse `ModuleWorkspace`/`MastersWorkspace`, no new layouts.
