# Stonexa ERP — Frontend Architecture

**Source reviewed:** `main` at `aa07fc7789408f83efb40f2d7d43cf2cebf7b7b9`; package `0.70.0`.

## Runtime stack
| Layer | Current implementation |
|---|---|
| UI | React 18 |
| Language | TypeScript |
| Build/dev server | Vite |
| Styling | Existing project CSS/design system |
| Icons | lucide-react |
| Test runner | Vitest |
| Persistence in reviewed transaction flows | Browser localStorage |

## Source organization
- `src/App.tsx` — application shell and page composition.
- `src/components/` — page workspaces and reusable UI.
- `src/data.ts` — navigation metadata, demo module data and shared module helpers.
- `src/types.ts` — shared application types.
- `src/erpTransactions.ts` — journal/inventory transaction primitives and local multi-key commit helpers.
- `src/documentNumbering.ts` — document series and year validation/assignment.
- `src/accountMapping.ts` — account-name/group mapping.
- `src/generalPurchaseIntegration.ts`, `src/generalPurchasePayments.ts` — General Purchase posting, settlement, advance and reversal integration.
- `src/components/FinanceWorkspace.tsx` — Accounting, chart of accounts, financial summary, bank reconciliation and inventory-related views.
- `src/components/PurchaseWorkspace.tsx` — Purchase workspace and General Purchase integration.
- `src/components/Modules.tsx` — module workflows, posting integration and posted-record protections.

## Transaction/data flow
1. A module validates user input and business rules.
2. A supported workflow creates journal and/or inventory movement records.
3. Transaction helpers validate records and write related localStorage keys with rollback attempts on write errors.
4. Journal/movement records retain source identifiers and reversal references.
5. Accounting workspaces derive journal, ledger, balance and reconciliation views from stored records.

Not every operational page/action is automatically integrated with the central journal. Confirm source behavior and add regression tests before documenting a posting as supported.

## Persistence boundary
- Data is browser-local for reviewed frontend workflows.
- localStorage is not a database and does not guarantee atomic multi-key commits, cross-tab locking, multi-user isolation or cross-device synchronization.
- Legacy module rows may coexist with structured journal/movement records; do not assume all historical rows were migrated.
- Future backend work must preserve transaction identity, idempotency, audit history, reversal references and company/branch scoping.

## Integrity rules
- Journal total debit must equal total credit.
- Journal lines cannot contain negative values or simultaneous debit and credit.
- Posted records must not be silently changed where this would orphan journal/stock records; use a supported reversal/correction path.
- An original journal entry can be reversed only once.
- Existing document numbers must match expected series and record year.
- Voucher and reversal calculations preserve paise precision to two decimal places where applicable.

See [Accounting current-state](./accounting/ACCOUNTING-CURRENT-STATE.md).

## Verification commands
```bash
npm ci
npm run typecheck
npm test
npm run lint
npm run build
```
A successful command proves only the checks it runs. Browser print/PDF rendering, responsive layout and real-device workflows require separate verification.

## Deferred architecture
Server API, PostgreSQL persistence, server-side authentication/authorization, database transactions, tenant isolation enforcement and centralized backup remain future work until implemented and verified in the active repository.
