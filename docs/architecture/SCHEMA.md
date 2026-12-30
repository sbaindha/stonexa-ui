# Stonexa ERP — Database Schema (Logical Design v0.13)

Status: **Design only.** No backend/database implemented yet (UI-only phase).
Stack target: PostgreSQL (production), Modular Monolith (FastAPI later).

## Global rules (apply to every table)

- `company_id` + `branch_id` on every business table (multi-tenant isolation — Part 5 / blueprint §8).
- Primary keys: UUID or `BIGSERIAL`; business codes unique per company (`UNIQUE(company_id, code)`).
- Audit columns everywhere: `created_by, created_at, updated_by, updated_at`.
- Stock and cost history are **append-only**: corrections via Reversal/Adjustment rows, never UPDATE/DELETE of posted rows.
- Cost rates are **effective-dated** (`effective_from`, `effective_to`); old production keeps the rate snapshot used at its time.
- Money: `NUMERIC(14,2)` in INR. Areas: `NUMERIC(10,2)` sq.ft. Dimensions stored as decimal feet + original ft/in entry.

## 1. Machine tables

| Table | Purpose | Key fields |
|---|---|---|
| `machine_master` | Machine details | `machine_id (MACH-001, unique)`, `company_id`, `branch_id`, `machine_name`, `machine_category_id FK`, `machine_type (Single Blade/Multi Blade/Gang Saw/Wire Saw…)`, `blade_count`, `blade_spacing`, `max_block_length/width/height`, `supported_thicknesses`, `power_rating`, `hourly_operating_cost`, `machine_status (Active/Maintenance)` |
| `machine_categories` | Cutting / Polishing / … | `id`, `name`, `active` |
| `machine_configurations` | Machine-specific settings (no schema change for new machines) | `machine_id FK`, `config_key`, `config_value`, `effective_from` |
| `machine_blade_details` | Blade count/details per machine | `machine_id FK`, `blade_no`, `blade_type`, `diameter`, `life_hours` |
| `machine_operators` | Operator assignment | `machine_id FK`, `employee_id FK`, `assigned_from/to` |
| `machine_maintenance_logs` | Maintenance history | `machine_id FK`, `ticket_no`, `task`, `priority`, `assigned_to`, `status`, `done_at` |

## 2. Thickness

| Table | Purpose | Key fields |
|---|---|---|
| `thickness_master` | Configurable thickness (never hardcode 2 cm/3 cm) | `thickness_id (THK-18, unique)`, `name`, `nominal_thickness`, `unit (mm/cm/inch)`, `tolerance`, `active` |

Nominal vs actual recorded separately on measurements; actual outside `nominal ± tolerance` raises QC warning.

## 3. Production tables

| Table | Purpose | Key fields |
|---|---|---|
| `production_orders` | Official cutting record per block (part) | `order_no (PO-CUT-…, unique)`, `date`, `block_id FK`, `granite_variety`, `machine_id FK`, `operator_id FK`, `cutting_plan (Sequential/Multiple)`, `target_thickness_id FK`, `planned_quantity`, `priority (Normal/Urgent)`, `planned_start/end`, `status (Draft→Approved→Scheduled→In Progress→Partially Completed→Completed, On Hold, Cancelled)`, `remarks` |
| `production_batches` | Cutting/polishing batch | `batch_code (CUT-…, unique)`, `order_id FK`, `operation`, `machine_id FK`, `operator_id FK`, `started_at/ended_at` |
| `production_operations` | Cutting / Polishing operations | `id`, `batch_id FK`, `operation_type`, `process_id FK` (Process Master), `input_ref`, `output_ref`, `machine_hours`, `labour_hours`, `status` |
| `production_machine_logs` | Machine running details | `operation_id FK`, `machine_id FK`, `running_hours`, `electricity_units`, `blade_consumption` |
| `production_consumptions` | Electricity / consumables | `operation_id FK`, `head (Electricity/Abrasive/Chemical/Consumable)`, `qty`, `unit`, `rate_snapshot`, `amount` |
| `production_outputs` | Generated slabs | `slab_id FK`, `operation_id FK`, `batch_id FK`, `length_ft`, `width_ft`, `thickness_actual`, `area_sqft`, `saleable_area_override` |
| `production_wastage` | Waste / loss | `operation_id FK`, `waste_kg`, `reason`, `cost` |
| `production_rework` | Rework records | `slab_id FK`, `reason`, `rework_cost`, `status` |
| `production_cost_allocations` | Cost distribution | `allocation_ref`, `source_head`, `driver (Area/Volume/Machine-Time/Labour)`, `target_type (Slab/Block/Batch)`, `target_id`, `amount` |

Machines never hardcode process: Product Master × Process Master × Machine Master × Production Order are separate; each operation records input/output/wastage/cost.

## 4. Inventory tables

| Table | Purpose | Key fields |
|---|---|---|
| `products` | Block / Slab / future Tile & Cut-to-Size (Phase-2 hooks: `status = Future`) | `code (unique)`, `name`, `type (Block/Slab/Tile/Cut-to-Size)`, `unit`, `status (Active/Future)` |
| `product_categories` | Classification | `id`, `name` |
| `block_master` | Block details | `block_code (BLK-…, unique)`, `supplier_party_id FK`, `purchase_order_id FK`, `purchase_invoice_no`, `granite_variety`, `landed_cost` |
| `block_measurements` | Block dimensions | `block_id FK`, `length`, `width`, `height`, `weight_kg`, `measured_at/by` |
| `slab_master` | Individual slab | `slab_code (SLB-…, unique)`, `source_block_id FK`, `production_batch_id FK`, `granite_variety`, `polish_type (Manual/Automatic)`, `polish_status (Pending/Complete)`, `grade (A/B/C)`, `location_id FK`, `stock_status (Available/Reserved/Sold/Dispatched/Rework)` |
| `slab_measurements` | Individual measurements | `slab_id FK`, `length_ft_in_entry`, `width_ft_in_entry`, `length_ft`, `width_ft`, `thickness_nominal_id FK`, `thickness_actual`, `area_sqft`, `saleable_area`, `corrected_of_id`, `corrected_by/at/reason` |
| `warehouses` | Warehouse master | `code`, `name`, `branch_id FK` |
| `warehouse_locations` | Row / Rack / Position | `warehouse_id FK`, `zone`, `row`, `rack`, `position`, `code (Row-A/Rack-05/Pos-12)` |
| `inventory_lots` | Batch / lot | `lot_code`, `product_type`, `reference_id` |
| `inventory_transactions` | Stock movement (append-only) | `txn_code (TXN-…, unique)`, `item_type (Block/Slab)`, `item_id`, `from_location`, `to_location`, `qty`, `ref_document`, `reversal_of_id NULL`, `txn_at/by` |
| `inventory_reservations` | Reserved stock | `slab_id FK`, `sales_order_id FK`, `reserved_at`, `released_at` |
| `inventory_adjustments` | Stock adjustments | `slab/block ref`, `old_qty`, `new_qty`, `reason`, `approved_by` |
| `quality_inspections` | QC details | `slab_id FK`, `inspector_id FK`, `result (Pass/Rework/Reject/Hold)`, `thickness_warning`, `remarks`, `inspected_at` |
| `product_grades` | Grade master | `code (A/B/C)`, `name`, `active` |

Flow: Block Inward → Block Issue → Slab Generation → Unpolished Stock → Polishing Issue/Receipt → QC (Pass → Finished Stock) → Sales Reservation → Dispatch. During polishing a slab is **not** in available stock; Rework slabs are excluded from saleable stock.

Traceability chain (FK): `slab → polishing batch → cutting batch → original block → supplier → purchase invoice`.

## 5. Costing tables

| Table | Purpose | Key fields |
|---|---|---|
| `cost_heads` | Cost categories | `code`, `name`, `type (Block/Cutting/Polishing/Quality/Other)` |
| `cost_rates` | Configurable rates (effective-dated) | `head_id FK`, `driver (Area/Machine-Time/Labour/Kg/Unit)`, `rate`, `effective_from`, `effective_to` |
| `machine_hour_rates` | Machine hour cost | `machine_id FK`, `rate_per_hour`, `inclusions (what the rate covers — avoid double-count with electricity)`, `effective_from/to` |
| `electricity_rates` | Electricity cost | `rate_per_unit`, `effective_from/to` |
| `labour_rates` | Labour cost | `employee/category`, `rate_per_hour`, `effective_from/to` |
| `material_consumptions` | Blade/abrasive/chemical use | `operation_id FK`, `material`, `qty`, `amount` |
| `production_costs` | Production cost per job/batch | `ref_type (Block/Batch/Slab)`, `ref_id`, `total_cost`, `cost_per_sqft`, `status (Finalized/Reconciled)` |
| `cost_allocation_rules` | Allocation methods | `name`, `basis (Area/Volume/Machine-Time/Labour)`, `config` |
| `cost_allocation_entries` | Allocated costs | `rule_id FK`, `target_type`, `target_id`, `amount`, `allocated_at/by` |
| `inventory_valuation` | Per-item valuation | `item_type (Block/Unpolished/Finished/Remnant/Scrap)`, `ref_id`, `valuation_basis`, `value` |
| `cost_reconciliation` | Cost ↔ accounting reconciliation | `period`, `inventory_asset_value`, `accounting_value`, `difference`, `reconciled_at/by` |

Valuation bases: Block = actual landed cost (Purchase + Freight + Loading + Other Direct); Unpolished Slab = block allocation + cutting; Finished Slab = unpolished + polishing (+ applicable); Remnant/Scrap = policy-based recoverable value. Finished-stock valuation must reconcile with accounting inventory asset value.

Slab cost example (spec §16): Allocated Block ₹5,000 + Cutting ₹350 + Polishing ₹250 + Quality/Handling ₹100 + Other ₹100 = **₹5,800 total**; at 50 sq.ft. saleable → **₹116/sq.ft.** Both values stored per slab; margin computed at sale time.

## 6. Masters supporting the above (already in UI)

`granite_master`, `party_master` (supplier/customer), `employee_master`, `unit_master`, `product_master` (= `products`), `process_master` (name/input/output/status; e.g. Block Cutting: Block→Raw Slabs).

## 7. System rules (Part 5) — enforcement points

1. **Unique IDs**: block, slab, production order, batch codes unique per company (DB unique constraints).
2. **Traceability**: FK chain above; slab history screen = join across batches/block/purchase.
3. **Stock control**: status transitions only via `inventory_transactions`; QC Pass required before Finished/Available; Dispatch posts accounting entry (outbox/event in monolith).
4. **Cost control**: no double allocation (unique allocation entries per source); effective-dated rates; cost snapshots immutable after finalization; reconciliation on production close.
5. **Audit**: `audit_log (entity, entity_id, user_id, action, old_value, new_value, reason, at)` written by triggers/service layer on every significant change.
