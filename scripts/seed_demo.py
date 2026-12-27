import os
import random
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import analytics
from app.db import SCHEMA

DEMO_LINKS = [
    {
        "slug": "fetch-guide",
        "target": "https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch",
        "title": "developer.mozilla.org",
        "days_ago": 24,
        "weight": 34,
    },
    {
        "slug": "bots-api",
        "target": "https://core.telegram.org/bots/api",
        "title": "core.telegram.org",
        "days_ago": 18,
        "weight": 26,
    },
    {
        "slug": "store",
        "target": "https://github.com/mohaedgom3a9p-art/Tahan-Store",
        "title": "github.com",
        "days_ago": 12,
        "weight": 17,
    },
    {
        "slug": "sqlite-notes",
        "target": "https://www.sqlite.org/wal.html",
        "title": "sqlite.org",
        "days_ago": 7,
        "weight": 9,
    },
    {
        "slug": "cv",
        "target": "https://example.com/hassan-el-tahan-cv.pdf",
        "title": "example.com",
        "days_ago": 3,
        "weight": 5,
        "paused": True,
    },
    {
        "slug": "old-campaign",
        "target": "https://example.com/winter-campaign",
        "title": "example.com",
        "days_ago": 30,
        "weight": 3,
        "expired": True,
    },
]

REFERRERS = [
    ("Direct", 42),
    ("google.com", 21),
    ("t.me", 14),
    ("linkedin.com", 9),
    ("github.com", 7),
    ("x.com", 5),
]

DEVICES = [("Mobile", 58), ("Desktop", 33), ("Tablet", 9)]
BROWSERS = [("Chrome", 47), ("Safari", 22), ("Firefox", 14), ("Edge", 11), ("Other", 6)]


def weighted(rng, pairs):
    labels = [label for label, _ in pairs]
    weights = [weight for _, weight in pairs]
    return rng.choices(labels, weights=weights, k=1)[0]


def main():
    database = os.environ.get("QASIR_DATABASE", "qasir-demo.db")
    path = Path(database)
    if path.exists():
        path.unlink()
    connection = sqlite3.connect(database)
    connection.row_factory = sqlite3.Row
    connection.executescript(SCHEMA)
    rng = random.Random(2026)
    now = datetime.now(timezone.utc).replace(microsecond=0)

    for link in DEMO_LINKS:
        created = now - timedelta(days=link["days_ago"])
        expires = None
        if link.get("expired"):
            expires = (now - timedelta(days=2)).isoformat()
        cursor = connection.execute(
            """
            INSERT INTO links (slug, target, title, created_at, expires_at, active, clicks)
            VALUES (?, ?, ?, ?, ?, ?, 0)
            """,
            (
                link["slug"],
                link["target"],
                link["title"],
                created.isoformat(),
                expires,
                0 if link.get("paused") else 1,
            ),
        )
        link_id = cursor.lastrowid
        total = 0
        for offset in range(link["days_ago"]):
            day = now - timedelta(days=offset)
            decay = max(0.15, 1 - (offset / max(link["days_ago"], 1)))
            volume = int(rng.gauss(link["weight"] * decay * 0.35, 1.4))
            for _ in range(max(0, volume)):
                moment = day.replace(
                    hour=rng.randint(7, 23),
                    minute=rng.randint(0, 59),
                    second=rng.randint(0, 59),
                )
                if moment > now:
                    moment = now - timedelta(minutes=rng.randint(1, 120))
                connection.execute(
                    """
                    INSERT INTO clicks (link_id, clicked_at, referrer, device, browser)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        link_id,
                        moment.isoformat(),
                        weighted(rng, REFERRERS),
                        weighted(rng, DEVICES),
                        weighted(rng, BROWSERS),
                    ),
                )
                total += 1
        connection.execute("UPDATE links SET clicks = ? WHERE id = ?", (total, link_id))

    connection.commit()
    count = connection.execute("SELECT COUNT(*) AS total FROM clicks").fetchone()["total"]
    connection.close()
    print(f"seeded {len(DEMO_LINKS)} links and {count} clicks into {database}")


if __name__ == "__main__":
    main()
