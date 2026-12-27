# Stonexa UI v0.16 — Testing Report

Date: 27 Dec 2026 · Version: 0.16.0 · Stack: React 18 + TypeScript (strict) + Vite 6 · No backend/API (demo)

## Automated checks (all passing)

| Check | Command | Result |
|---|---|---|
| TypeScript strict | `npm run typecheck` | Pass (noUnusedLocals/Parameters on) |
| Lint | `npm run lint` (ESLint flat config) | Pass, 0 problems |
| Unit tests | `npm test` (Vitest) | **56 passed** — metricValueFor (6), buildTrend chart helpers (4), compareCell sorting (2), v0.5 flow helpers (6), v0.6 costing + permissions (4), v0.7 UI pages (2), v0.9 trace/masters (2), machine profiles (3), ft/in measurement + production orders (3), thickness + stock movements (4), slab/job costing (2), acceptance criteria Part 7 (9), production architecture Part 8 (5), polishing/QC detail (3), en/hi copy parity (1) |
| Production build | `npm run build` | Pass — main chunk 113.24 kB (gzip 32.21), react vendor 141.74 kB (gzip 45.48, cacheable), lazy page chunks: Worker 28.75, Modules 33.48, Masters 11.47 kB; CSS 42.09 kB (gzip 9.31) |

## Browser checks performed

- Login screen loads; demo login (any email/password) opens Owner dashboard. ✓
- Page refresh keeps login, role, language and current page (session persisted in localStorage). ✓ (screenshot-verified)
- Dashboard Production Trend: period datasets (7D/30D/3M/6M/1Y), hover crosshair + callout with target difference, smooth curve, round dots. ✓
- Machine Utilization donut fill matches the displayed overall % (data-driven). ✓
- Help (?) opens a help dialog (shortcuts + demo notes), Esc/backdrop close. ✓
- Worker Home renders; Scan QR / Report issue open working modals. Scan modal click-verified end-to-end in browser (entered `BLK-2026-0012` → "Found: BLK-2026-0012 — Block cutting"); report saves to localStorage.
- Cross-module flows verified end-to-end in browser: (1) Purchase order received (PO-0277) auto-creates Block Yard row `BLK-0277`; (2) that block appears in Production's block selection, and Start sets its yard status to `Reserved`; (3) adding a slab in Production creates the Slab Inventory row (`SLB-2026-001 · Black Galaxy · 10 × 5 ft · 18 mm · Available`), Mark Polished updates its finish to `Polished · Rack A1`, deleting removes it; (4) leftover entry returns to Block Yard stock as a `REM-…` remnant row.
- v0.6 verified in browser: Purchase with status Pending creates an approval; Dashboard shows Factory Intelligence panel (cost/sq.ft, yield, wastage, slabs, block, machine) and Pending approvals panel; notification bell shows the pending count; Approve sets the approval status to Approved (all screenshot/DOM-verified). Permissions (delete owner-only, approve owner/supervisor, operator limited) and costing math are unit-tested; CSV export buttons are present on Masters/Modules tables.
- QC result / polishing completion / sales dispatch sync to Slab Inventory (unit-tested helpers); activity timeline entries are recorded on create/edit/delete and shown in View dialogs.
- v0.7 UI/UX screens (frontend only, backend deferred): Edge Cutting, Tile Inventory, Quotations, Invoices, Dispatch & Transport, Enquiries, Attendance, Payroll, Ledger, GST Reports, Roles & Permissions, Audit Log — 27 nav items total. Dispatch and Payroll pages screenshot-verified in browser (metrics, records, status filters render correctly); nav completeness + new metric keywords unit-tested.
- v0.8 P0-gap screens (UI only): Company & Branches, Raw Material, Production Planning, Costing & Profit — 31 nav items total. Company page browser-verified (renders, zero console errors); running/low-stock metric keywords unit-tested.
- v0.9 production-model masters (UI only): Product Master + Process Master tabs in Masters (Phase-2 hooks: Granite Tile / Cut-to-Size as Future status), Slab Inventory SOURCE BLOCK + BATCH trace columns, Production Planning OPERATIONS column. Browser-verified (Product Master rows incl. Future, slab trace tail renders, zero console errors); trace-tail helper + master seeds unit-tested.
- v0.10 machine architecture (UI only): Machine Master extended (Machine ID MACH-001/002, Category, Blade Count, Blade Spacing, Max Block L×W×H, Supported Thickness, Cost/Hour); Production Task shows selected machine profile chips (method Sequential vs Multiple derived from machine type, operator select from Employee Master, persisted in production job). Browser-verified both machine types render correct chips, zero console errors; machineProfile helper unit-tested.
- v0.11 production management (UI only): Production Orders module (order no/date/block/granite/machine/operator/plan/target thickness/planned qty/priority + lifecycle statuses Draft→Scheduled→In Progress→Completed/On Hold); slab entry in Feet+Inches with auto decimal conversion and optional saleable-area override for irregular slabs; thickness options derived from selected machine's supported list (configurable, not hardcoded); Polishing module gains HOURS + RESULT columns incl. batch-with-individual-results row (20 slabs: 18 Pass · 2 Rework); Production Task references PO-CUT-2026-0048. Browser-verified (Production Orders page, ft/in inputs, profile-driven thickness options), zero console errors; ftInToFt + lifecycle statuses unit-tested.
- v0.12 thickness/inventory/costing (UI only): Thickness Master (nominal + unit + tolerance + Active/Inactive; seeds 16/18/20/30 Active, 12 Inactive) — slab options = Active master ∩ machine-supported; Nominal vs Actual thickness recorded separately, out-of-tolerance actual shows amber QC warning in Production Task and chip on slab row; Slab Inventory gains POLISH/GRADE/LOCATION/COST (₹) columns; Stock Movements ledger module (Supplier→Block Yard→Cutting→Unpolished→Polishing→QC→Finished→Customer chain) view-only for all roles (system transactions, no hand edit/delete); Polishing gains COST (₹) column (manual labour vs auto machine examples). Browser-verified (Thickness Master rows, Stock Movements 8 rows with Add disabled, Actual thickness input), zero console errors; tolerance helpers + movement chain unit-tested.
- v0.13 slab/job costing (UI only): Slab Inventory gains RATE (₹/SQ.FT) column (cost ÷ area, stored alongside total slab cost — Sheet §16 example ₹5,800 / 50 sq.ft = ₹116/sq.ft); Costing & Profit gains BLOCK COST (₹) + CUTTING (₹) + POLISHING (₹) component columns that sum to PRODUCTION COST (₹) (double-allocation guard, Sheet §16/§17); SCHEMA.md added (design-only DB doc: production/inventory/costing tables, company+branch scoping, audit columns, append-only movements, effective-dated rates). Browser-verified (Slab RATE column + 3 seed rates, Costing component columns render), zero console errors; component-sum + rate column unit-tested.
- v0.14 screen-list completion + acceptance criteria (UI only): Production Dashboard, Unpolished Slab Stock, Finished Slab Stock, Warehouse Management (COMPANY→BRANCH→FACTORY→WAREHOUSE→YARD/ZONE/ROW/RACK hierarchy), Stock Adjustment (save creates approval; supervisor view-only), Remnant / Scrap, Cost Reconciliation (allocated vs actual, variance); Masters gains Cost Head Master (5 heads) + Rate Configuration (8 rates: Machine/Labour/Electricity — seeds match COST_RATES). Existing screens cover the rest of Part 6 (Block Selection/Cutting Entry/Slab Generation/Measurement/Completion inside Production Task; Manual+Automatic Polishing in Polishing module; Slab Detail/QR via View dialog + slab-code scan; Production/Slab Cost Sheet + allocation + profitability in Costing/Slab Inventory). Part 7's 13 scenarios mapped to 9 new acceptance unit tests (single-sequential vs multi-multiple, unique slab IDs via nextSlabCodeFrom helper now used by Production Task, configured thickness + tolerance warning, manual labour ₹18 vs auto machine ₹12 polishing cost, per-slab area×rate=cost consistency — SLB-0423 seed rate fixed ₹116→₹120, rework/rejection out of saleable valuation, dispatch reduces stock, remnant left after partial consumption, reconciliation allocated=actual). Browser-verified (Production Dashboard + Remnant / Scrap pages, Cost Head Master CH-001 + Rate Configuration tabs in Masters), zero console errors; acceptance tests unit-tested.
- v0.15 production architecture Part 8 (UI only): Cutting Plan screen (block dimensions, target thickness, kerf, direction, planned cuts, expected qty/output/waste; Single sequential vs Multi simultaneous) + Cutting Entry screen (start/end time, actual blades, slabs made, downtime, power units, remarks — slab generation starts on completion); Production Orders gain SUPERVISOR + REMARKS columns; Slab Inventory gains VOLUME (CFT) + WEIGHT (kg) per slab (demo granite density 76.46 kg/cft; seed values match slabMeasurements helper); thickness recorded in real mm (not limited to 2/3 cm) with mm/cm display toggle in Production Task + batch cell showing Order → Batch → Slab trace; scanning slab code SLB-0421 in Worker Home shows full QR detail (slab → original block → production batch → cutting machine → dimensions → thickness → polishing status → grade → location → cost/sq.ft → sale status). Browser-verified (Cutting Plan rows PLAN-001 / 412 sq.ft, Slab VOLUME/WEIGHT seed values 3.25 cft · 249 kg etc. after clearing old stored rows, SLB-0421 scan detail incl. CUT-2026-0141 + Row-A · Rack A1), zero console errors; slabMeasurements/formatThickness + Part 8 shape/sum tests unit-tested.
- v0.16 polishing + QC detail Part 9 (UI only): Polishing gains FINISH (configurable: Mirror Gloss/Honed/Flamed), START/END TIME, CONSUMABLES, LABOUR COST (₹) + MACHINE COST (₹) split (Manual = labour-based, time + material consumption; Automatic = machine-based, running hours + consumption), REMARKS; status lifecycle Pending → Issued → In Progress → Completed → QC Pending → Passed, with Rework Required → Rework In Progress → Rework Completed / Rejected on failure — rework is a separate order row (POL-0112) treated as new expense with its own history. Quality gains per-slab parameter columns (Surface Quality Pass/Defect, Crack Yes/No, Colour Variation grade, Patch Yes/No, Actual Thickness mm, Dimension, Polish Quality grade, Edge Condition Pass/Defect) with RESULT as final decision (Passed / Rework / Reject; seed Pending = awaiting inspection); QC-0184 shows re-inspection after rework passing; metric renamed Approved slabs → Passed slabs (new passed metric rule); RESULT=Rejected on save still creates QC rejection approval. Grades A/B/C noted configurable by admin. Browser-verified (Polishing rework row + labour/machine cost-split columns, Quality parameter columns + QC-0184 + 20.1 mm actual thickness), zero console errors; lifecycle + manual/auto cost split + QC parameter tests unit-tested.
- No horizontal overflow at 912px viewport width (tablet-size check via DOM measurement; CSS breakpoints at 760/900/1100px present).

## Feature checklist vs v0.4 scope

| Spec item | Status |
|---|---|
| CRUD (Add/Edit/View/Delete) in all modules + Masters | Done — View detail dialog, 2-step delete confirm |
| Search | Done (all tables) |
| Status filters | Done where STATUS/RESULT exists |
| Date filter | Done in modules with DATE column (month filter) |
| Sorting | Done — click any column header (▲/▼), numeric-aware |
| Pagination | Done — 10 per page, Prev/Next + page indicator |
| Form validation | Done — required fields, Masters name-unique + 10-digit mobile checks |
| Local Storage persistence | Done — Masters, each module, production job, session, reports |
| Production workflow | Done — Block selection → Machine → Start/Pause/Resume/Complete → individual slabs (L×W ft, thickness mm, area auto, grade, polishing/QC/stock status) → Leftover → Waste → Production Summary totals |
| Hindi/English, mobile responsive, role navigation | Done |
| Cross-module automatic data flow | Done (basic) — Purchase inward → Block Yard; Production block selection from Block Yard + Reserved/Completed status; slabs → Slab Inventory; QC/polishing/dispatch status sync; leftover → remnant stock; approvals + costing + activity timeline added in v0.6. All via localStorage demo stores |
| Advanced reports | Not in v0.4 (planned v0.5) |
| Backend / API / PostgreSQL | Not included (demo, by design) |

## Known limitations

- All data is demo data stored only in the browser (localStorage); clearing site data resets it.
- Login accepts any credentials (no real authentication without a backend).
- Module metrics are keyword-derived from demo rows.
- Responsive checks: no horizontal overflow measured at 912px width; dedicated phone-width screenshot testing was not performed (no viewport-resize tooling in this environment) — CSS breakpoints exist at 640/760/900/1100px.

## How to run

- `run.bat` (Windows, handles Node PATH) or `npm install` → `npm run dev`
- Production preview: `npm run build` → `npm run preview`
