from datetime import datetime, timedelta, timezone

from app import analytics


def test_detect_device_mobile():
    assert analytics.detect_device("Mozilla/5.0 (Android 14; Mobile)") == "Mobile"


def test_detect_device_tablet():
    assert analytics.detect_device("Mozilla/5.0 (iPad; CPU OS 17_0)") == "Tablet"


def test_detect_device_desktop_fallback():
    assert analytics.detect_device("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)") == "Desktop"


def test_detect_browser_prefers_edge_over_chrome():
    agent = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36 Edg/120.0"
    assert analytics.detect_browser(agent) == "Edge"


def test_detect_browser_chrome():
    agent = "Mozilla/5.0 AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
    assert analytics.detect_browser(agent) == "Chrome"


def test_detect_browser_unknown():
    assert analytics.detect_browser("curl/8.4.0") == "Other"


def test_referrer_label_without_referrer_is_direct():
    assert analytics.referrer_label(None) == "Direct"
    assert analytics.referrer_label("") == "Direct"


def test_referrer_label_strips_www():
    assert analytics.referrer_label("https://www.google.com/search") == "google.com"


def test_referrer_label_treats_own_host_as_direct():
    assert analytics.referrer_label("http://qasir.test/x", own_host="qasir.test") == "Direct"


def test_record_click_increments_counter(client, created, connection):
    analytics.record_click(connection, 1, None, "Mozilla/5.0 (Windows NT 10.0) Chrome/120", None)
    analytics.record_click(connection, 1, "https://news.ycombinator.com", "curl/8", None)
    row = connection.execute("SELECT clicks FROM links WHERE slug = ?", (created["slug"],)).fetchone()
    assert row["clicks"] == 2


def test_daily_series_fills_missing_days(client, created, connection):
    analytics.record_click(connection, 1, None, "curl/8", None)
    series = analytics.daily_series(connection, 1, days=7)
    assert len(series) == 7
    assert series[-1]["clicks"] == 1
    assert sum(point["clicks"] for point in series) == 1


def test_daily_series_ignores_old_clicks(client, created, connection):
    old = (datetime.now(timezone.utc) - timedelta(days=40)).replace(microsecond=0).isoformat()
    connection.execute(
        "INSERT INTO clicks (link_id, clicked_at, referrer, device, browser) VALUES (1, ?, 'Direct', 'Desktop', 'Other')",
        (old,),
    )
    connection.commit()
    series = analytics.daily_series(connection, 1, days=7)
    assert sum(point["clicks"] for point in series) == 0


def test_breakdown_orders_by_volume(client, created, connection):
    analytics.record_click(connection, 1, "https://a.example", "curl/8", None)
    analytics.record_click(connection, 1, "https://a.example", "curl/8", None)
    analytics.record_click(connection, 1, "https://b.example", "curl/8", None)
    top = analytics.breakdown(connection, 1, "referrer")
    assert top[0]["label"] == "a.example"
    assert top[0]["clicks"] == 2


def test_breakdown_rejects_unknown_column(connection):
    try:
        analytics.breakdown(connection, 1, "password")
    except ValueError as error:
        assert "password" in str(error)
    else:
        raise AssertionError("breakdown accepted an unknown column")


def test_totals_reports_active_days(client, created, connection):
    analytics.record_click(connection, 1, None, "curl/8", None)
    summary = analytics.totals(connection, 1)
    assert summary["clicks"] == 1
    assert summary["active_days"] == 1
    assert summary["last_click"] is not None
