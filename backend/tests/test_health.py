from fastapi.testclient import TestClient

from app.main import create_app


def test_health_check():
    client = TestClient(create_app())
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_routes_exist_only_under_api_prefix():
    client = TestClient(create_app())
    assert client.get("/health").status_code == 404
    unknown = client.get("/api/does-not-exist")
    assert unknown.status_code == 404
    assert unknown.headers["content-type"].startswith("application/json")
