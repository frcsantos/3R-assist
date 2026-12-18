from fastapi.testclient import TestClient

from app.api.deps import get_reviewer_repository
from app.main import create_app
from app.models.reviewer import ReviewerResponse


class FakeRepository:
    def __init__(self):
        self.saved = {}

    async def list_for_expert(self, expert_id):
        return [r for (e, _), r in self.saved.items() if e == expert_id]

    async def save(self, case_id, payload):
        response = ReviewerResponse(
            case_id=case_id,
            values=payload.values,
            status=payload.status,
            elapsed_ms=payload.elapsed_ms,
            client_updated_at=payload.client_updated_at,
            updated_at="2026-01-01T00:00:00Z",
        )
        self.saved[(payload.expert_id, case_id)] = response
        return response


def _client(monkeypatch, repo):
    monkeypatch.setattr("app.api.routes.reviewer.get_settings", lambda: type("S", (), {"database_url": "x"})())
    app = create_app()
    app.dependency_overrides[get_reviewer_repository] = lambda: repo
    return TestClient(app)


def test_save_then_list(monkeypatch):
    client = _client(monkeypatch, FakeRepository())
    body = {"expert_id": "E1", "values": {"species": "rat"}, "status": "complete", "elapsed_ms": 5, "client_updated_at": 9}
    assert client.put("/api/reviewer/responses/RC01", json=body).status_code == 200
    listed = client.get("/api/reviewer/responses", params={"expert_id": "E1"}).json()
    assert [r["case_id"] for r in listed] == ["RC01"]
    assert listed[0]["values"] == {"species": "rat"}


def test_rejects_bad_status(monkeypatch):
    client = _client(monkeypatch, FakeRepository())
    body = {"expert_id": "E1", "status": "done"}
    assert client.put("/api/reviewer/responses/RC01", json=body).status_code == 422


def test_503_without_database(monkeypatch):
    client = _client(monkeypatch, FakeRepository())
    monkeypatch.setattr("app.api.routes.reviewer.get_settings", lambda: type("S", (), {"database_url": ""})())
    assert client.get("/api/reviewer/responses", params={"expert_id": "E1"}).status_code == 503
