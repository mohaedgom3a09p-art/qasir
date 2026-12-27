import pytest

from app import create_app


@pytest.fixture
def limited_app(tmp_path):
    return create_app(
        {
            "TESTING": True,
            "DATABASE": str(tmp_path / "limited.db"),
            "BASE_URL": "http://qasir.test",
            "CREATE_LIMIT": 2,
            "CREATE_WINDOW": 3600,
        }
    )


def test_third_creation_is_throttled(limited_app):
    client = limited_app.test_client()
    first = client.post("/api/links", json={"target": "https://one.example"})
    second = client.post("/api/links", json={"target": "https://two.example"})
    third = client.post("/api/links", json={"target": "https://three.example"})
    assert first.status_code == 201
    assert second.status_code == 201
    assert third.status_code == 429
    assert "Too many links" in third.get_json()["error"]
