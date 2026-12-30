# Role-wise Navigation Matrix

Sidebar visibility per role (Owner / Supervisor / Operator).
Locked by unit test `role-wise navigation matrix (v0.18)` in `src/data.test.ts`
and enforced in `src/data.ts` `navGroups[].roles`.

| Module | Owner | Supervisor | Operator |
|---|---|---|---|
| Dashboard | ✓ | ✓ | — |
| Worker Home | ✓ | ✓ | ✓ |
| Production | ✓ | ✓ | ✓ |
| Masters | ✓ | — | — |
| Purchase | ✓ | — | — |
| Block Yard | ✓ | ✓ | — |
| Polishing | ✓ | ✓ | ✓ |
| Slab Inventory | ✓ | ✓ | — |
| Quality Control | ✓ | ✓ | — |
| Sales & Dispatch | ✓ | — | — |
| Accounting | ✓ | — | — |
| Reports | ✓ | ✓ | — |
| Maintenance | ✓ | ✓ | — |
| Users & Settings | ✓ | — | — |

## Screen mapping notes

- **Sales & Dispatch** row → `sales`, `dispatch`, `quotations`, `invoices`
  screens (all Owner-only nav).
- **Users & Settings** row → `users`, `settings`, `roles`, `auditLog`,
  `company` screens (all Owner-only nav).
- **Production** row screen `production` is open to Operator; planning/order
  screens (`productionOrders`, `cuttingPlan`, `cuttingEntry`, `planning`)
  remain Owner/Supervisor.
- Modules added after this matrix keep their current roles (operational
  screens Owner+Supervisor; financial screens Owner-only nav, supervisor
  view-only inside `canDo` where the screen is shared).
