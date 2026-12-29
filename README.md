# Stonexa UI v0.65.0

React + TypeScript + Vite UI preview for granite-factory workflows. The frontend remains a browser-local demo; the backend folder contains reusable FastAPI foundation code but is not yet connected to the UI.

## Run locally

```powershell
npm install
npm run typecheck
npm test
npm run lint
npm run build
npm run dev
```

## Project structure

- `src/App.tsx` — application shell, role preview, navigation and error boundary.
- `src/copy.ts` — Hindi/English UI text.
- `src/data.ts` — navigation, demo module data and workflow helpers.
- `src/components/Dashboard.tsx` — owner/supervisor dashboards.
- `src/components/Worker.tsx` — worker home and production task flow.
- `src/components/Masters.tsx` — master-data CRUD in localStorage.
- `src/components/Modules.tsx` — module workspaces and local CRUD.
- `backend/` — FastAPI foundation, environment configuration and password/JWT helpers.

## v0.45.0 changes

- Module table sorting is now keyboard-operable using real buttons instead of click-only table headers.
- Sort state is exposed through `aria-sort` for assistive technology.
- Deleting the last row on a later page clamps pagination to a valid page.
- Backend password hashing/verification and typed access/refresh JWT helpers are implemented; token decoding validates expiry and token type.
- Backend configuration trims CORS origins and refuses the unsafe default signing key in production.
- SQLAlchemy engine enables `pool_pre_ping`; SQLite connections are configured for local tests.
- Backend setup/security limitations and environment variables are documented.

## Demo and backend limitations

- Login accepts any email/password; it is not real authentication.
- Role switching is a client-side preview and is not a security boundary.
- Frontend records and approvals persist only in browser localStorage; they are not shared between users or devices.
- Dashboard figures and several module metrics are illustrative/demo values.
- The backend has health endpoints and reusable auth helpers only. There is no user database, login endpoint, server-side RBAC, business-module API, Alembic migration set, or frontend API integration yet.
- Tile and cut-to-size remain future-phase placeholders.
- No production-readiness or full browser/device test claim is made by this release.


Frontend UI/UX audit notes for v0.45.0: see `UI-UX-AUDIT-v0.45.0.md`.


## v0.45.0 changes

- Module records tables now support configurable page sizes (10/25/50), clearable active filters, clearer matching-record counts, and improved mobile pagination/action controls.
- Frontend-only release; backend and database sources are unchanged.
- See `UI-UX-AUDIT-v0.45.0.md` and `TESTING-REPORT-v0.45.0.md`.

## v0.48.1 changes

- Hardened Block Purchase Step 1 draft persistence and validation.
- Added draft edit, search and confirmed delete actions.
- Corrected negotiated-rate summary to average ₹/TON.
- Improved local date handling, dialog keyboard behavior and responsive layout.
- See `BLOCK-PURCHASE-STEP1-v0.48.1.md` and `TESTING-REPORT-v0.48.1.md` for scope and verification limits.


## v0.48.2 changes

- Added Step 2 individual block measurements to each Block Purchase draft.
- Added multiple block rows, editable dimensions, quality, optional photo and notes.
- CFT is calculated from L × W × H in feet and is not used as the purchase valuation basis.
- Legacy Step 1 drafts load with no blocks by default.
- See `BLOCK-PURCHASE-STEP2-v0.48.2.md`, `UI-UX-AUDIT-v0.48.2.md` and `TESTING-REPORT-v0.48.2.md`.


## v0.48.3 — Block Purchase Step 3: Weighment

Added individual block TON entry and truck gross/tare weighment with block-wise allocation and 0.01 TON reconciliation. See `BLOCK-PURCHASE-STEP3-v0.48.3.md`, `UI-UX-AUDIT-v0.48.3.md`, and `TESTING-REPORT-v0.48.3.md`. Draft-only; no inventory posting.


## v0.48.4 — Block Purchase Step 4
Added block-wise indicative purchase valuation (TON × negotiated ₹/TON), pending-weight indicators and total purchase estimate. No supplier bill, ledger or stock posting is performed. See `BLOCK-PURCHASE-STEP4-v0.48.4.md` and `TESTING-REPORT-v0.48.4.md`.

## v0.48.5 — Block Purchase Step 5: Inward & Permanent Block IDs
Added an explicit inward confirmation panel, per-block validation, truck-weight reconciliation, Draft/Inwarded register status, and permanent `BLK-YYYY-####` IDs on inward. This is a browser-local simulation only; no real stock ledger or server-side approval is created. See `BLOCK-PURCHASE-STEP5-v0.48.5.md`, `UI-UX-AUDIT-v0.48.5.md`, and `TESTING-REPORT-v0.48.5.md`.


## v0.48.6 — Block Purchase Step 6: Supplier Bill & Additional Expenses
Added post-inward supplier invoice capture with invoice number/date, taxable value, GST estimate, separate freight/loading/royalty/other expenses, bill-vs-block valuation reconciliation, and indicative landed cost. Duplicate supplier invoice numbers are blocked within the local register. This remains browser-local demo data; no supplier ledger, GST accounting, payment, or backend posting is performed. See `BLOCK-PURCHASE-STEP6-v0.48.6.md`, `UI-UX-AUDIT-v0.48.6.md`, and `TESTING-REPORT-v0.48.6.md`.

## v0.48.7 — Block Purchase Step 7: Supplier Payment & Ledger UI
Added browser-local supplier payment entries after inward and supplier bill capture, including payment date, amount, mode, transaction reference, payment history, paid-to-date and outstanding calculations. Multiple partial payments are supported and overpayment is blocked. No bank verification or accounting ledger posting is performed. See `BLOCK-PURCHASE-STEP7-v0.48.7.md`, `UI-UX-AUDIT-v0.48.7.md`, and `TESTING-REPORT-v0.48.7.md`.


## v0.48.9 — Block Purchase Step 9

Final frontend validation pass: persisted-record shape checks, protection for inwarded purchase deletion, duplicate Permanent Block ID guard, and CSV download cleanup. See `BLOCK-PURCHASE-STEP9-v0.48.9.md`, `UI-UX-AUDIT-v0.48.9.md`, and `TESTING-REPORT-v0.48.9.md`. Backend stock/accounting posting is not included.


## v0.64.0 — Frontend integrity hardening

- Corrected ledger posting direction: customer receipts reduce debtor balances, supplier payments reduce creditor balances, supplier bills increase creditor balances, and expenses debit expense heads.
- Added signed running-balance metadata and voucher-reference deduplication for new ledger entries; monetary postings preserve two decimal places.
- Purchase payment edits/deletions now use accounting reversal vouchers; bill revisions reverse prior supplier/transporter postings and post revised values with linked voucher references.
- Purchase inward now creates permanent Block Yard records; supplier-bill save updates per-block landed cost, excluding GST and allocating freight/loading/royalty/other expenses by TON.
- Production cost lookup can derive a block's landed cost from the current Block Purchase records.
- Empty local module datasets remain empty after reload instead of being repopulated with demo rows; malformed row data is backed up before replacement.
- Generic delete is disabled for transaction records with downstream effects; module and master save/delete handlers recheck permissions.
- Added local JSON backup/restore in Settings. The backup excludes login session data and is browser-local, not cloud/server backup.
- Reconciliation now flags invalid freight modes/GST rates and scopes duplicate transporter bill checks to transporter + bill number.
- Backend files and database implementation are intentionally unchanged in this frontend-only release.

See `FRONTEND-AUDIT-FIXES-v0.64.0.md` and `TESTING-REPORT-v0.64.0.md` for scope and verification status.


## v0.65.0 — Frontend transaction controls

- Added a balanced double-entry journal model with debit/credit validation, duplicate source protection, and immutable reversal-entry generation.
- Added frontend journal posting for accounting vouchers, invoice vouchers, and payroll vouchers.
- Added append-only inventory movement records and reversal helpers. QC status changes and sales dispatch now write a movement record alongside the affected slab stock rows using best-effort multi-key rollback.
- Added a local transaction log for committed multi-key writes.
- Upgraded local JSON backups to v2 with an integrity checksum while retaining v1 restore compatibility. The checksum detects accidental corruption; it is not a security signature.
- Added tests for journal balancing, voucher account direction, inventory movement/reversal, permission boundaries, and backup integrity.

Frontend-only scope remains in force. No backend, PostgreSQL, server authentication, or server-enforced authorization was implemented. Full automated tests/typecheck/build remain unverified because dependency installation timed out.
