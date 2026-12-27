from datetime import datetime, timedelta, timezone

from .urls import host_of

DEVICE_RULES = (
    ("Tablet", ("ipad", "tablet", "kindle", "silk/", "playbook")),
    ("Mobile", ("mobi", "iphone", "ipod", "android", "blackberry", "windows phone")),
)

BROWSER_RULES = (
    ("Edge", ("edg/", "edgios/", "edga/")),
    ("Opera", ("opr/", "opera")),
    ("Samsung Internet", ("samsungbrowser",)),
    ("Firefox", ("firefox/", "fxios/")),
    ("Chrome", ("chrome/", "crios/", "chromium/")),
    ("Safari", ("safari/",)),
)


def now_iso():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def detect_device(user_agent):
    agent = (user_agent or "").lower()
    for label, markers in DEVICE_RULES:
        if any(marker in agent for marker in markers):
            return label
    return "Desktop"


def detect_browser(user_agent):
    agent = (user_agent or "").lower()
    for label, markers in BROWSER_RULES:
        if any(marker in agent for marker in markers):
            return label
    return "Other"


def referrer_label(referrer, own_host=None):
    host = host_of(referrer)
    if not host:
        return "Direct"
    if own_host and host == own_host.lower():
        return "Direct"
    return host


def record_click(connection, link_id, referrer=None, user_agent=None, own_host=None):
    connection.execute(
        """
        INSERT INTO clicks (link_id, clicked_at, referrer, device, browser)
        VALUES (?, ?, ?, ?, ?)
        """,
        (
            link_id,
            now_iso(),
            referrer_label(referrer, own_host),
            detect_device(user_agent),
            detect_browser(user_agent),
        ),
    )
    connection.execute(
        "UPDATE links SET clicks = clicks + 1 WHERE id = ?",
        (link_id,),
    )
    connection.commit()


def daily_series(connection, link_id, days=30):
    today = datetime.now(timezone.utc).date()
    start = today - timedelta(days=days - 1)
    rows = connection.execute(
        """
        SELECT substr(clicked_at, 1, 10) AS day, COUNT(*) AS total
        FROM clicks
        WHERE link_id = ? AND substr(clicked_at, 1, 10) >= ?
        GROUP BY day
        """,
        (link_id, start.isoformat()),
    ).fetchall()
    counted = {row["day"]: row["total"] for row in rows}
    series = []
    for offset in range(days):
        day = start + timedelta(days=offset)
        key = day.isoformat()
        series.append({"day": key, "clicks": counted.get(key, 0)})
    return series


def breakdown(connection, link_id, column, limit=6):
    allowed = {"referrer", "device", "browser"}
    if column not in allowed:
        raise ValueError(f"Unknown breakdown column: {column}")
    rows = connection.execute(
        f"""
        SELECT {column} AS label, COUNT(*) AS total
        FROM clicks
        WHERE link_id = ?
        GROUP BY {column}
        ORDER BY total DESC, label ASC
        LIMIT ?
        """,
        (link_id, limit),
    ).fetchall()
    return [{"label": row["label"], "clicks": row["total"]} for row in rows]


def recent_clicks(connection, link_id, limit=25):
    rows = connection.execute(
        """
        SELECT clicked_at, referrer, device, browser
        FROM clicks
        WHERE link_id = ?
        ORDER BY clicked_at DESC, id DESC
        LIMIT ?
        """,
        (link_id, limit),
    ).fetchall()
    return [dict(row) for row in rows]


def totals(connection, link_id):
    row = connection.execute(
        """
        SELECT COUNT(*) AS clicks,
               COUNT(DISTINCT substr(clicked_at, 1, 10)) AS active_days,
               MAX(clicked_at) AS last_click
        FROM clicks
        WHERE link_id = ?
        """,
        (link_id,),
    ).fetchone()
    return {
        "clicks": row["clicks"] or 0,
        "active_days": row["active_days"] or 0,
        "last_click": row["last_click"],
    }
