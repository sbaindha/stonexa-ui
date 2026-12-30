"""Stonexa GraniteFlow API — application entrypoint (Step 1 foundation).

Run: uvicorn app.main:app --reload --port 8000
Health: GET /health and GET /api/v1/health
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import settings

app = FastAPI(title="Stonexa GraniteFlow API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api/v1")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "stonexa-api", "env": settings.environment}
