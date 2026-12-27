# Stonexa UI v0.5

React + TypeScript + Vite UI preview. This version corrects module-specific demo records and columns for Purchase, Block Yard, Polishing, Slab Inventory, Quality Inspection, Sales, Accounting, Reports, Users & Roles, Maintenance, and Settings.

## Run locally

```powershell
npm install
npm run build
npm run dev
```

All records are illustrative demo data. No backend or database is connected.

## Project structure

```
src/
  App.tsx              App shell (sidebar, topbar, page switching) + error boundary
  copy.ts              English/Hindi UI text
  data.ts              Nav groups, master config, module demo data, metric helpers
  types.ts             Language / Role / Page types
  components/
    Dashboard.tsx      Owner + supervisor dashboards, production trend chart
    Worker.tsx         Worker home + production task (slab entry)
    Masters.tsx        Master data CRUD (localStorage)
    Modules.tsx        All other modules (add/edit/delete in localStorage)
    Login.tsx          Demo login screen
  data.test.ts         Vitest tests (metric helpers + copy parity)
```

## Checks

```powershell
npm run typecheck   # tsc --noEmit (strict, incl. noUnusedLocals)
npm test            # vitest
npm run lint        # eslint src
npm run build       # typecheck + production build
```

## Demo limitations

- Login accepts any email/password (no server-side auth yet); role switching is a client-side preview.
- Dashboard figures and module metrics are computed from demo rows by keyword matching — replace with server aggregates when a backend exists.
- Records added in Masters/modules persist only in this browser's localStorage.
