# Stonexa UI v0.41.0 — Testing Report

Date: 28 Dec 2026 · Stack: React 18 + TypeScript + Vite 6; FastAPI backend foundation.

## Changes

- Module table headers now use keyboard-operable sort buttons and expose `aria-sort`.
- Deleting a row clamps the current page to the remaining result set.
- Backend password hashing/verification and access/refresh JWT helpers are implemented.
- Production configuration rejects the development signing key and requires explicit CORS origins.
- SQLAlchemy connections use `pool_pre_ping`; SQLite gets thread-compatible connection options.
- README and backend setup documentation updated to accurately describe implemented functionality and limitations.

## Verification

| Check | Result | Notes |
|---|---|---|
| Source archive extraction | Pass | v0.40.0 source extracted and inspected. |
| TypeScript/TSX syntax transpilation | Pass | 11 source files transpiled; 0 syntax diagnostics. This does not replace strict typecheck. |
| Python syntax compilation | Pass | `python -m compileall -q backend`; runtime dependencies are not installed. |
| ZIP integrity | Pass | 61 entries; `unzip -t` and Python `ZipFile.testzip()` passed; no `.pyc` or `__pycache__` files. |
| Dependency installation | Blocked | npm install timed out; registry dependency installation did not complete. |
| `npm run typecheck` / `npm run build` | Not verified | Dependencies unavailable/incomplete. |
| `npm test` / `npm run lint` | Not run | Vitest and ESLint could not be installed. |
| API runtime/JWT integration tests | Not run | FastAPI, SQLAlchemy, python-jose and passlib are not installed in this environment. |
| Browser/device testing | Not run | No browser session available for this pass. |

## Important limitations

This is not a production-ready full ERP. Frontend data remains localStorage demo data. Login accepts arbitrary credentials; client-side role selection is not authorization. Backend has no user persistence, login endpoint, refresh-token rotation/revocation, server-side RBAC, business APIs, or complete Alembic migrations. Tile and cut-to-size are future-phase placeholders.


## v0.42.0 Frontend UI/UX verification
- CSS brace balance: PASS (681 opening / 681 closing braces).
- TS/TSX syntax transpilation: PASS (11 source files; zero syntax diagnostics).
- Full typecheck and Vitest execution: BLOCKED because project npm dependencies are not installed in the audit environment.
- Browser/device visual testing: NOT PERFORMED.
- Scope: frontend-only; backend/database files unchanged.
