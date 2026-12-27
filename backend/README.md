# Stonexa GraniteFlow API (backend)

Step 1 foundation skeleton — FastAPI app with health endpoints only.
No business modules yet (see `../docs/ROADMAP.md`).

## Run (local)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

- Health: http://localhost:8000/health
- API v1 health: http://localhost:8000/api/v1/health
- Interactive docs (FastAPI): http://localhost:8000/docs

## Notes

- Database engine is created lazily: the skeleton runs before PostgreSQL
  exists. `DATABASE_URL` defaults to a local PostgreSQL DSN (Step 2 sets up
  the real database + Alembic migrations in `migrations/`).
- Auth helpers in `app/core/security.py` are stubs until Step 2
  (JWT access + refresh tokens). Nothing is faked.
- Frontend (existing React app in `../src`) is unchanged and talks to this
  API only when later steps wire it in.
