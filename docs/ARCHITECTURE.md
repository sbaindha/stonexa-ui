# Architecture

## Current state (Step 1)

```
stonexa-ui/
├── src/                 # Existing React + TS frontend (untouched)
│   ├── App.tsx          # Shell, session, ErrorBoundary
│   ├── components/      # Dashboard, Worker, Masters, Modules, Login
│   ├── copy.ts          # en/hi UI strings
│   ├── data.ts          # Demo data + helpers (will become API services later)
│   ├── types.ts
│   └── styles.css
├── backend/             # NEW — FastAPI skeleton (this step)
│   ├── app/
│   │   ├── core/        # config, database, security (auth = Step 2)
│   │   ├── api/         # versioned routers (/api/v1)
│   │   ├── models/      # SQLAlchemy models (Step 2+)
│   │   ├── schemas/     # Pydantic schemas
│   │   ├── services/    # business logic
│   │   ├── repositories/# data access
│   │   ├── modules/     # domain modules
│   │   └── main.py
│   ├── migrations/      # Alembic (Step 2)
│   └── requirements.txt
├── database/            # schema.sql design draft (Step 1)
├── docs/                # ROADMAP.md, ARCHITECTURE.md
├── SCHEMA.md            # Full DB design reference
└── TESTING-REPORT.md
```

## Rules carried into backend design

1. **Multi-company isolation** — every domain table carries `company_id`
   (+ `branch_id` where relevant).
2. **Single source of truth** — stock changes only through recorded
   transactions (append-only), never silent edits.
3. **Traceability** — slab → polishing batch → cutting batch → block →
   supplier → purchase invoice, preserved by IDs.
4. **Audit trail** — user/date/time on every important change.
5. **Effective-dated rates** — rate changes never rewrite history.
6. **No hardcoded process** — product/process/machine masters + production
   orders drive behaviour (UI already follows this; API keeps it).

## Frontend integration path (later steps)

`src/data.ts` demo helpers (readStoredRows/writeStoredRows etc.) will be
replaced step-by-step by API service calls; screens and layout stay the same.
Demo login becomes real JWT login in Step 2.
