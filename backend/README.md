# Stonexa GraniteFlow API (backend)

FastAPI foundation with health endpoints, PostgreSQL-ready SQLAlchemy session setup, environment validation, and reusable password/JWT helpers. Business-module APIs, user persistence, refresh-token rotation/revocation, and server-side RBAC are not yet implemented.

## Run locally (Windows PowerShell)

```powershell
cd backend
python -m venv .venv
.venv\\Scripts\\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --port 8000
```

- Health: http://localhost:8000/health
- API v1 health: http://localhost:8000/api/v1/health
- Interactive docs: http://localhost:8000/docs

## Tests

From the repository root:

```powershell
python -m pip install -r backend/requirements-dev.txt
$env:PYTHONPATH = (Resolve-Path backend).Path
python -m pytest backend/tests -q
```

GitHub Actions CI runs backend tests alongside frontend typecheck, unit tests, lint and production build.

## Security helper usage

`app.core.security` exposes `hash_password`, `verify_password`, `create_access_token`, `create_refresh_token`, and `decode_token`. Tokens are HS256 signed and include a subject, type, expiry, issued-at time and unique token ID. The caller must still load the subject from the user database, check that the user is active, enforce permissions, and implement refresh-token rotation/revocation. Do not treat a decoded token alone as proof of authorization.

Set a unique `SECRET_KEY` of at least 32 characters and explicit `CORS_ORIGINS` before using `ENVIRONMENT=production`. Never commit `.env` or production secrets.

## Database

The SQLAlchemy engine uses `pool_pre_ping`; SQLite connections get `check_same_thread=False` for local tests. PostgreSQL remains the intended deployment database. Alembic migrations and business models are not yet supplied, so this release does not create application tables or connect the frontend to the API. Do not use the current localStorage accounting workflow as a multi-user production ledger.
