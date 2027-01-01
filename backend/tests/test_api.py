from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_root_health_endpoint_reports_service_status():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["service"] == "stonexa-api"


def test_versioned_health_endpoint_reports_api_version():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "v1"}
