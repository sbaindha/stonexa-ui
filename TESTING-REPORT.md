# Stonexa UI v0.4 — Testing Report

Date: 27 Dec 2026 · Version: 0.4.0 · Stack: React 18 + TypeScript (strict) + Vite 6 · No backend/API (demo)

## Automated checks (all passing)

| Check | Command | Result |
|---|---|---|
| TypeScript strict | `npm run typecheck` | Pass (noUnusedLocals/Parameters on) |
| Lint | `npm run lint` (ESLint flat config) | Pass, 0 problems |
| Unit tests | `npm test` (Vitest) | **13 passed** — metricValueFor (6), buildTrend chart helpers (4), compareCell sorting (2), en/hi copy parity (1) |
| Production build | `npm run build` | Pass — main chunk 68.05 kB (gzip 20.39), react vendor 141.74 kB (gzip 45.48, cacheable), lazy page chunks: Worker 19.43, Modules 16.51, Masters 10.42 kB; CSS 41.14 kB (gzip 9.15) |

## Browser checks performed

- Login screen loads; demo login (any email/password) opens Owner dashboard. ✓
- Page refresh keeps login, role, language and current page (session persisted in localStorage). ✓ (screenshot-verified)
- Dashboard Production Trend: period datasets (7D/30D/3M/6M/1Y), hover crosshair + callout with target difference, smooth curve, round dots. ✓
- Machine Utilization donut fill matches the displayed overall % (data-driven). ✓
- Help (?) opens a help dialog (shortcuts + demo notes), Esc/backdrop close. ✓
- Worker Home renders; Scan QR / Report issue open working modals. Scan modal click-verified end-to-end in browser (entered `BLK-2026-0012` → "Found: BLK-2026-0012 — Block cutting"); report saves to localStorage.
- Cross-module flow verified end-to-end: starting the cutting job and adding a slab in Production automatically creates the matching row in Slab Inventory (`SLB-2026-001 · Black Galaxy · Cutting · WIP · 10 × 5 ft · 18 mm · Available`), and deleting the slab removes it.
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
| Cross-module automatic data flow | Done (basic) — slabs produced in Production auto-appear in Slab Inventory (add/delete synced via localStorage); other modules remain independent demo stores |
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
