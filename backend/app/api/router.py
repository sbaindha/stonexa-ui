"""API v1 router. Module routers are included here as steps land."""
from fastapi import APIRouter

api_router = APIRouter()


@api_router.get("/health")
def health_v1() -> dict:
    return {"status": "ok", "version": "v1"}
