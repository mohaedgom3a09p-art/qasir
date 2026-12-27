from app.analytics import now_iso


def test_redirect_sends_visitor_to_target(client, created):
    response = client.get(f"/{created['slug']}")
    assert response.status_code == 302
    assert response.headers["Location"] == created["target"]


def test_redirect_counts_the_click(client, created):
    client.get(f"/{created['slug']}")
    payload = client.get(f"/api/links/{created['slug']}").get_json()
    assert payload["link"]["clicks"] == 1


def test_unknown_slug_renders_not_found(client):
    response = client.get("/nothing-here")
    assert response.status_code == 404


def test_paused_link_stops_redirecting(client, created):
    client.post(f"/api/links/{created['slug']}/toggle")
    response = client.get(f"/{created['slug']}")
    assert response.status_code == 404


def test_expired_link_stops_redirecting(client, created, connection):
    connection.execute(
        "UPDATE links SET expires_at = ? WHERE slug = ?",
        ("2020-01-01T00:00:00+00:00", created["slug"]),
    )
    connection.commit()
    response = client.get(f"/{created['slug']}")
    assert response.status_code == 404


def test_live_expiry_still_redirects(client, created, connection):
    connection.execute(
        "UPDATE links SET expires_at = ? WHERE slug = ?",
        (now_iso(), created["slug"]),
    )
    connection.commit()
    response = client.get(f"/{created['slug']}")
    assert response.status_code == 404


def test_click_records_referrer_and_device(client, created, connection):
    client.get(
        f"/{created['slug']}",
        headers={
            "Referer": "https://twitter.com/someone",
            "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        },
    )
    row = connection.execute("SELECT * FROM clicks").fetchone()
    assert row["referrer"] == "twitter.com"
    assert row["device"] == "Mobile"
    assert row["browser"] == "Safari"
