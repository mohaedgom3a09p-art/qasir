def test_create_returns_short_link(client):
    response = client.post("/api/links", json={"target": "https://example.com/docs"})
    assert response.status_code == 201
    link = response.get_json()["link"]
    assert link["target"] == "https://example.com/docs"
    assert link["short_url"] == f"http://qasir.test/{link['slug']}"
    assert len(link["slug"]) == 7
    assert link["clicks"] == 0
    assert link["active"] is True


def test_create_accepts_custom_slug(client):
    response = client.post(
        "/api/links", json={"target": "https://example.com", "slug": "My-Docs"}
    )
    assert response.status_code == 201
    assert response.get_json()["link"]["slug"] == "my-docs"


def test_duplicate_custom_slug_is_rejected(client):
    client.post("/api/links", json={"target": "https://example.com", "slug": "dup"})
    response = client.post("/api/links", json={"target": "https://other.com", "slug": "dup"})
    assert response.status_code == 409
    assert "taken" in response.get_json()["error"]


def test_reserved_slug_is_rejected(client):
    response = client.post("/api/links", json={"target": "https://example.com", "slug": "api"})
    assert response.status_code == 400
    assert response.get_json()["field"] == "slug"


def test_bad_target_is_rejected(client):
    response = client.post("/api/links", json={"target": "javascript:alert(1)"})
    assert response.status_code == 400
    assert response.get_json()["field"] == "target"


def test_expiry_is_stored(client):
    response = client.post(
        "/api/links", json={"target": "https://example.com", "expires_in_days": 5}
    )
    assert response.status_code == 201
    assert response.get_json()["link"]["expires_at"] is not None


def test_list_returns_newest_first(client):
    first = client.post("/api/links", json={"target": "https://one.example"}).get_json()["link"]
    second = client.post("/api/links", json={"target": "https://two.example"}).get_json()["link"]
    payload = client.get("/api/links").get_json()
    assert payload["count"] == 2
    assert payload["links"][0]["slug"] == second["slug"]
    assert payload["links"][1]["slug"] == first["slug"]


def test_get_single_link(client, created):
    payload = client.get(f"/api/links/{created['slug']}").get_json()
    assert payload["link"]["slug"] == created["slug"]


def test_unknown_link_returns_404(client):
    response = client.get("/api/links/doesnotexist")
    assert response.status_code == 404
    assert "does not exist" in response.get_json()["error"]


def test_delete_removes_link(client, created):
    response = client.delete(f"/api/links/{created['slug']}")
    assert response.status_code == 200
    assert client.get(f"/api/links/{created['slug']}").status_code == 404


def test_toggle_pauses_and_resumes(client, created):
    paused = client.post(f"/api/links/{created['slug']}/toggle").get_json()["link"]
    assert paused["active"] is False
    resumed = client.post(f"/api/links/{created['slug']}/toggle").get_json()["link"]
    assert resumed["active"] is True


def test_health_reports_counts(client, created):
    payload = client.get("/health").get_json()
    assert payload["status"] == "ok"
    assert payload["links"] == 1


def test_list_survives_junk_paging(client, created):
    payload = client.get("/api/links?limit=abc&offset=-4").get_json()
    assert payload["count"] == 1


def test_list_clamps_limit(client, created):
    payload = client.get("/api/links?limit=99999").get_json()
    assert payload["count"] == 1
