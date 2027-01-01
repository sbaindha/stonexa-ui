# Stonexa ERP — Current Development Roadmap

**Status baseline:** `main` commit `67e93e34cf4297e6dff02c371b7bac369084a183`, package `0.70.0`.

This current status supersedes the original Step 1-only progress summary. Older versioned records remain historical snapshots.

## Delivery status
| Area | Status | Remaining work / verification |
|---|---|---|
| Frontend foundation and navigation | Implemented | Keep inventory and role matrix synchronized with source |
| Factory masters and operations UI | Frontend implemented | End-to-end operational workflow/persistence audit |
| Block Purchase | Frontend workflow implemented and documented | Reconcile calculation, bill, payment, GST and inventory edge cases |
| General Purchase | Accounting/payment integration implemented | Full bill/payment/advance/return/reversal reconciliation |
| Accounting workspace | Separate pages and central journal/ledger views implemented | Verify every source workflow, opening balances, reports and period controls |
| Sales invoice/receipt posting | Supported flows implemented | Audit all status transitions, cancellation, refunds and credit/debit notes |
| Sales dispatch stock/COGS | Supported flows implemented | Verify edit/cancel/reversal and per-slab allocation paths |
| Stock transfer | Approval-linked location update and movement history implemented | Verify full location hierarchy, all item types and cross-device concurrency |
| Stock adjustment | +1 new Block/Slab and -1 write-off approvals post inventory movements and balanced journals | Broader multi-item quantity adjustments and valuation/reconciliation |
| Stock movement ledger | Read-only canonical ledger; Block Purchase inward and new Sales Dispatch post per-item movements atomically | Reconcile legacy aggregate movements and audit production, remnants, QC, returns and transfers end-to-end |
| Production output | Supervisor approval atomically consumes source Block, posts each slab/remnant movement, creates QC Pending slab stock and usable remnant stock; volume-based cost allocation and production loss journal implemented | Verified granite-specific density is now maintained in Granite Master and required for production approval; actual cost heads are now required at Worker submission (cutting/machine, labour, polishing, consumables, electricity, other overhead and waste processing); connect the separate cutting/polishing machine master rate calculator to Worker job-level machine-hour and power-unit capture, and reconcile those amounts to source vouchers; reconcile cost-clearing account and QC/dispatch; cross-device concurrency requires backend |
| Payroll | Gross/deduction/net posting, period-specific vouchers and paise precision implemented | Full payroll-period, payment, reversal and statutory deduction audit |
| Document numbering | Series/year validation and legacy duplicate repair implemented | Cross-device uniqueness requires backend |
| Print/PDF and exports | Print actions/layouts implemented for key registers and Master Data | Browser visual QA, multi-page/large dataset and cross-browser checks pending |
| Security | Frontend checks and role restrictions exist | Server-side authorization and security review pending |
| Automated tests | Vitest and GitHub CI workflows exist | Expand integration coverage and record main CI evidence |
| Backend/database | Deferred | API, PostgreSQL, migrations, server transactions and authentication |
| Multi-company/branch production controls | UI/data model elements exist | Server-enforced tenant isolation and end-to-end validation |

## Priority order
1. Reconcile production cost clearing with actual payroll, machine, consumable and overhead cost capture; add machine-hour and power-unit capture and link each actual production cost head to its source expense/payment voucher; reconcile the production cost clearing account, then reconcile slab/block balances, remnants, transfers, QC, returns and dispatch.
2. Complete accounting source-to-journal mapping; test create/edit/settle/cancel/reverse paths.
3. Perform browser-level Print/PDF visual QA against filters, totals, columns, page breaks and long multi-page registers.
4. Update current user guides for active modules and roles.
5. Expand browser-level and responsive/device test coverage.
6. Plan backend/API and PostgreSQL only after frontend workflows and business rules are signed off.

## Historical plan
The original Step 1–10 sequence (database foundation, masters, purchase, production, inventory, costing, sales, accounting and final ERP) remains a high-level historical plan. Old “future” labels do not describe current frontend status. Backend/database steps remain deferred.

## Definition of done
- Latest `main` source is the baseline.
- Business rule and affected workflow are identified.
- Regression tests are added, or the reason they cannot be automated is recorded.
- CI passes; failures are fixed before merge.
- Relevant current documentation is updated in the same PR.
- Merge and main-branch CI/deployment are verified separately.
- Manual/browser checks are labelled pending unless actually performed.
