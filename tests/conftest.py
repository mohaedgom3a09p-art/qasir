import pytest

from app import create_app
from app.db import get_db


@pytest.fixture
def app(tmp_path):
    database = tmp_path / "qasir-test.db"
    application = create_app(
        {
            "TESTING": True,
            "DATABASE": str(database),
            "BASE_URL": "http://qasir.test",
            "CREATE_LIMIT": 0,
            "SECRET_KEY": "test",
        }
    )
    yield application


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def connection(app):
    with app.app_context():
        yield get_db()


@pytest.fixture
def created(client):
    response = client.post("/api/links", json={"target": "https://example.com/a/very/long/path"})
    return response.get_json()["link"]
