# GraniteFlow ERP — Development Roadmap

## Steps

1. **Project Foundation** — Architecture, repository, folder structure,
   environment setup. ✅ (is step me: `backend/` FastAPI skeleton,
   `database/` schema draft, ye `docs/`; maujooda frontend structure retained)
2. **Database Foundation** — Company, Branch, Users, Roles, Permissions
   (PostgreSQL + Alembic, JWT auth).
3. **Master Management** — Party, Items, Granite Varieties, Machines, Units.
4. **Purchase & Block Inventory** — Supplier, block purchase, inward, yard.
5. **Production Management** — Single Blade, Multi Blade, slab generation,
   polishing.
6. **Finished Goods Inventory** — Individual slab tracking, stock management.
7. **Costing Management** — Block cost, slab cost, production expenses.
8. **Sales & Dispatch** — Orders, invoices, payments, delivery.
9. **Accounting & GST** — Ledger, cash, bank, financial reports.
10. **Final ERP** — Dashboard, reports, security, testing, deployment.

## Technology stack

| Component | Technology |
|---|---|
| Frontend | React + TypeScript (existing app in `../src`, retained as-is) |
| Backend | Python + FastAPI (`../backend`) |
| Database | PostgreSQL (design draft in `../database/schema.sql`) |
| Cache | Redis (deployment step) |
| Background jobs | Celery (deployment step) |
| Authentication | JWT + refresh token (Step 2) |
| Deployment | Docker + Cloudflare (final step) |

UI library note: maujooda app apne custom CSS design system par already
kaam karta hai (components Dashboard/Worker/Masters/Modules/Login). Tailwind
+ shadcn/ui migration bina wajah nahi hoga — design system pehle se consistent
hai; backend API wire hone par frontend structure waisa hi rahega.

## Progress

- UI/UX demo (v0.1–v0.17): saari screens localStorage demo data ke saath ready.
- Step 1 Foundation: backend skeleton + DB design draft + docs.\n- Production costing: separate cutting/polishing machine-cost capture and accounting reconciliation UI are implemented in the frontend. Reconciliation supports partial allocations and enforces production clearing and source voucher/account limits. See `docs/accounting/PRODUCTION-COST-RECONCILIATION.md`. Backend persistence, atomic multi-user locking and browser end-to-end verification remain open.
